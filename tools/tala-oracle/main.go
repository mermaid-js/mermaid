// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// Command tala-oracle writes the TALA goldens and test vectors for
// @mermaid-js/layout-tala. Run it by hand from this folder with `go run .`.
// See README.md.
//
// TALA's engine is in d2's internal/ tree, so no other module may import it.
// The oracle therefore copies the pinned d2 module (from the module cache)
// into a temporary folder, adds the two driver files in _inject/ to that copy,
// and builds the driver there. Go's -overlay flag cannot do this, because it
// refuses to replace files inside the module cache.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
)

const d2Module = "github.com/d2lang/d2"

// goVersion is the toolchain the goldens are made with. Go's math and
// math/rand code could change in another release.
const goVersion = "go1.27.4"

// stageCases get per-stage snapshots. The first four each take a different
// path through the pipeline: trees, clusters, sequences, and a hierarchy in
// containers. The others are there so that every stage changes something in
// at least one case, which is what a stage's port is checked against:
// self_edges_large (edge labels and self-loops: Preprocess, Dejitter,
// SwapEdgePorts, TraceEdgesToShapeBorder, PlaceLabels), dejitter_container
// (Transpose, OptimizeClusters), cluster_overlap (NudgeEdgeChannels) and
// cluster_overlap_2 (FixClusterEdgeBranching), and hierarchy_container_no_crossings,
// where PlaceLabels moves nine container labels (#1493). No case of TALA's testdata
// changes anything at Crosshatch, SimplifyEdgeRoutes, ReorderDuplicates or
// ShortcutEdgeRoutes. A stage file is named after its case, so two stage
// cases must not share a name.
var stageCases = []string{
	"layout/basic_tree",
	"layout/clusters",
	"layout/sequence",
	"layout/hierarchy_subgraphs",
	"layout/self_edges_large",
	"layout/dejitter_container",
	"layout/hierarchy_container_no_crossings",
	"regression/cluster_overlap",
	"regression/cluster_overlap_2",
}

func main() {
	out := flag.String("out", filepath.Join("..", "..", "packages", "conformance", "src", "tala", "generated"), "output folder; its contents are replaced")
	target := flag.String("target", "wasm", "wasm (the committed goldens) or native (for comparisons only)")
	only := flag.String("only", "", "run only the cases whose family/name contains this text; skips stages and vectors")
	keep := flag.Bool("keep", false, "keep the temporary build folder")
	check := flag.String("check", "", "comma-separated graph JSON files to read and lay out with TALA; writes nothing")
	tryReroute := flag.String("try-reroute", "", "comma-separated laid-out graph JSON files to reroute with and without node labels; writes nothing")
	flag.Parse()
	if runtime.Version() != goVersion {
		fail(fmt.Errorf("this is %s; run the oracle with GOTOOLCHAIN=%s", runtime.Version(), goVersion))
	}
	if *target != "wasm" && *target != "native" {
		fail(fmt.Errorf("-target must be wasm or native"))
	}
	outGiven := false
	flag.Visit(func(f *flag.Flag) { outGiven = outGiven || f.Name == "out" })
	if (*only != "" || *target != "wasm") && !outGiven && *check == "" && *tryReroute == "" {
		fail(fmt.Errorf("-only and -target native need their own -out, so the committed goldens stay whole"))
	}
	names := map[string]bool{}
	for _, id := range stageCases {
		name := id[strings.Index(id, "/")+1:]
		if names[name] {
			fail(fmt.Errorf("two stage cases are named %s", name))
		}
		names[name] = true
	}
	if err := run(*out, *target, *only, *check, *tryReroute, *keep); err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "tala-oracle:", err)
	os.Exit(1)
}

type moduleInfo struct {
	Path    string
	Version string
	Dir     string
	Origin  struct{ Hash string }
}

func run(out, target, only, check, tryReroute string, keep bool) error {
	if _, err := os.Stat(filepath.Join("_inject", "main.go")); err != nil {
		return fmt.Errorf("run the oracle from tools/tala-oracle: %w", err)
	}
	out, err := filepath.Abs(out)
	if err != nil {
		return err
	}
	work, err := os.MkdirTemp("", "tala-oracle-")
	if err != nil {
		return err
	}
	if keep {
		fmt.Fprintln(os.Stderr, "tala-oracle: build folder", work)
	} else {
		defer os.RemoveAll(work)
	}

	module, err := downloadD2()
	if err != nil {
		return err
	}
	d2 := filepath.Join(work, "d2")
	if err := prepareD2(module.Dir, d2); err != nil {
		return err
	}
	staging := filepath.Join(work, "out")
	engine := filepath.Join(work, "engine")
	if err := goBuild(d2, target, engine, "./d2layouts/d2talalayout/internal/taloracle"); err != nil {
		return err
	}
	if check != "" {
		// Only reads the files and lays them out: nothing is written, so the
		// committed goldens stay as they are.
		paths, err := absolutePaths(check)
		if err != nil {
			return err
		}
		return execute(target, engine, "-check", paths)
	}
	if tryReroute != "" {
		// Only reads the files and reroutes them: nothing is written.
		paths, err := absolutePaths(tryReroute)
		if err != nil {
			return err
		}
		return execute(target, engine, "-try-reroute", paths)
	}
	args := []string{
		"-testdata", filepath.Join(d2, "d2layouts", "d2talalayout", "internal", "testdata"),
		"-out", staging,
	}
	if only != "" {
		inputs, err := filepath.Abs("inputs")
		if err != nil {
			return err
		}
		args = append(args, "-only", only, "-inputs", inputs)
	} else {
		// The hand-made laid-out graphs of cases/, sorted by name.
		rerouteFiles, err := filepath.Glob(filepath.Join("cases", "*.json"))
		if err != nil {
			return err
		}
		reroutes, err := absolutePaths(strings.Join(rerouteFiles, ","))
		if err != nil {
			return err
		}
		refinement, err := filepath.Abs(filepath.Join("built", "refinement.json"))
		if err != nil {
			return err
		}
		inputs, err := filepath.Abs("inputs")
		if err != nil {
			return err
		}
		postprocess, err := filepath.Abs(filepath.Join("built", "postprocess.json"))
		if err != nil {
			return err
		}
		args = append(args, "-stages", strings.Join(stageCases, ","), "-reroutes", reroutes, "-refinement", refinement, "-inputs", inputs, "-postprocess", postprocess)
	}
	if err := execute(target, engine, args...); err != nil {
		return err
	}
	if only == "" {
		vectors := filepath.Join(work, "vectors")
		if err := goBuild(".", target, vectors, "./vectors"); err != nil {
			return err
		}
		if err := execute(target, vectors, "-out", filepath.Join(staging, "vectors")); err != nil {
			return err
		}
	}
	if only == "" {
		if err := matchTalaGoldens(d2, staging); err != nil {
			return err
		}
	}
	if err := writeManifest(staging, module, target); err != nil {
		return err
	}
	if err := os.RemoveAll(out); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(out), 0o755); err != nil {
		return err
	}
	return os.CopyFS(out, os.DirFS(staging))
}

// absolutePaths makes each path of a comma-separated list absolute: the
// program runs in Node, from another folder.
func absolutePaths(list string) (string, error) {
	var paths []string
	for _, path := range strings.Split(list, ",") {
		absolute, err := filepath.Abs(strings.TrimSpace(path))
		if err != nil {
			return "", err
		}
		paths = append(paths, absolute)
	}
	return strings.Join(paths, ","), nil
}

// downloadD2 fetches the d2 version that go.mod requires.
func downloadD2() (moduleInfo, error) {
	var info moduleInfo
	listed, err := output(".", nil, "go", "list", "-m", "-f", "{{.Version}}", d2Module)
	if err != nil {
		return info, err
	}
	data, err := output(".", nil, "go", "mod", "download", "-json", d2Module+"@"+strings.TrimSpace(listed))
	if err != nil {
		return info, err
	}
	if err := json.Unmarshal([]byte(data), &info); err != nil {
		return info, err
	}
	if info.Dir == "" {
		return info, fmt.Errorf("go mod download gave no folder for %s", d2Module)
	}
	return info, nil
}

// prepareD2 copies the module (the module cache is read-only) and adds the
// driver: engine, routing and placement files that reach unexported code, and a main
// package inside d2talalayout/internal, the only place that may import it.
func prepareD2(source, d2 string) error {
	if err := os.CopyFS(d2, os.DirFS(source)); err != nil {
		return err
	}
	talalayout := filepath.Join(d2, "d2layouts", "d2talalayout", "internal")
	if err := copyFile(filepath.Join("_inject", "engine_oracle.go"), filepath.Join(talalayout, "engine", "zz_taloracle.go")); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "routing_oracle.go"), filepath.Join(talalayout, "routing", "zz_taloracle.go")); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "placement_oracle.go"), filepath.Join(talalayout, "placement", "zz_taloracle.go")); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Join(talalayout, "taloracle"), 0o755); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "authored.go"), filepath.Join(talalayout, "taloracle", "authored.go")); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "postprocess.go"), filepath.Join(talalayout, "taloracle", "postprocess.go")); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "labels.go"), filepath.Join(talalayout, "taloracle", "labels.go")); err != nil {
		return err
	}
	if err := copyFile(filepath.Join("_inject", "mermaid.go"), filepath.Join(talalayout, "taloracle", "mermaid.go")); err != nil {
		return err
	}
	// The root package's Layout, as the Mermaid plugin runs it (#1480).
	if err := copyFile(filepath.Join("_inject", "root_oracle.go"), filepath.Join(d2, "d2layouts", "d2talalayout", "zz_taloracle.go")); err != nil {
		return err
	}
	return copyFile(filepath.Join("_inject", "main.go"), filepath.Join(talalayout, "taloracle", "main.go"))
}

func copyFile(from, to string) error {
	data, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	return os.WriteFile(to, data, 0o644)
}

// childEnv runs every go command on the oracle's own toolchain, and builds
// for js/wasm unless native is asked.
func childEnv(target string) []string {
	env := append(os.Environ(), "GOTOOLCHAIN="+runtime.Version(), "GOFLAGS=-mod=readonly")
	if target == "wasm" {
		env = append(env, "GOOS=js", "GOARCH=wasm")
	}
	return env
}

func goBuild(dir, target, binary, pkg string) error {
	_, err := output(dir, childEnv(target), "go", "build", "-trimpath", "-tags", "scheduler.none", "-o", binary, pkg)
	return err
}

// execute runs a built program. A js/wasm program runs in Node with Go's own
// wasm_exec_node.js.
func execute(target, binary string, args ...string) error {
	var cmd *exec.Cmd
	if target == "wasm" {
		goroot, err := output(".", nil, "go", "env", "GOROOT")
		if err != nil {
			return err
		}
		runner := filepath.Join(strings.TrimSpace(goroot), "lib", "wasm", "wasm_exec_node.js")
		cmd = exec.Command("node", append([]string{runner, binary}, args...)...)
	} else {
		cmd = exec.Command(binary, args...)
	}
	cmd.Stdout = os.Stderr
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

func output(dir string, env []string, name string, args ...string) (string, error) {
	cmd := exec.Command(name, args...)
	cmd.Dir = dir
	cmd.Env = env
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	data, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("%s %s: %w\n%s", name, strings.Join(args, " "), err, stderr.String())
	}
	return string(data), nil
}

type manifestFile struct {
	Path   string `json:"path"`
	Bytes  int    `json:"bytes"`
	SHA256 string `json:"sha256"`
}

// writeManifest lists every file the run wrote, with its size and hash, and
// what produced it. It holds no time and no machine name, so two runs on the
// same toolchain write the same bytes.
func writeManifest(staging string, module moduleInfo, target string) error {
	var files []manifestFile
	err := filepath.WalkDir(staging, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(staging, path)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(data)
		files = append(files, manifestFile{Path: filepath.ToSlash(rel), Bytes: len(data), SHA256: hex.EncodeToString(sum[:])})
		return nil
	})
	if err != nil {
		return err
	}
	slices.SortFunc(files, func(a, b manifestFile) int { return strings.Compare(a.Path, b.Path) })
	platform := "js/wasm"
	if target == "native" {
		platform = runtime.GOOS + "/" + runtime.GOARCH
	}
	manifest := map[string]any{
		"generator":  "tools/tala-oracle",
		"d2Module":   module.Path,
		"d2Version":  module.Version,
		"d2Commit":   module.Origin.Hash,
		"go":         runtime.Version(),
		"buildTags":  []string{"scheduler.none"},
		"platform":   platform,
		"stageCases": stageCases,
		"files":      files,
	}
	data, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(staging, "manifest.json"), append(data, '\n'), 0o644)
}

// matchTalaGoldens checks the layout outputs against TALA's own goldens
// (internal/testdata/layout/<case>/graph.exp.json), which the driver formats
// the same way. A difference means the oracle no longer runs TALA as its
// tests do.
func matchTalaGoldens(d2, staging string) error {
	layouts := filepath.Join(d2, "d2layouts", "d2talalayout", "internal", "testdata", "layout")
	entries, err := os.ReadDir(layouts)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if !entry.IsDir() {
			continue
		}
		expected, err := os.ReadFile(filepath.Join(layouts, entry.Name(), "graph.exp.json"))
		if err != nil {
			return err
		}
		got, err := os.ReadFile(filepath.Join(staging, "layout", entry.Name()+".output.json"))
		if err != nil {
			return err
		}
		if !bytes.Equal(expected, got) {
			return fmt.Errorf("layout/%s differs from TALA's graph.exp.json", entry.Name())
		}
	}
	return nil
}
