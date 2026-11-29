// Mermaid's own code, under the MIT License: see the repository's LICENSE.

package main

// The Mermaid goldens (#1480): for each file of `inputs/mermaid/`, the Mermaid adapter's graph
// of a flowchart fixture, the graph D2's Layout would apply (d2talalayout.OracleMermaidLayout,
// with D2's default seeds), written as `mermaid/<case>.json`, and the input copied beside as
// `mermaid/<case>.input.json`.

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/d2lang/d2/d2layouts/d2talalayout"
)

func writeMermaidCases(ctx context.Context, inputs, out string) error {
	files, err := filepath.Glob(filepath.Join(inputs, "mermaid", "*.json"))
	if err != nil {
		return err
	}
	slices.Sort(files)
	if len(files) == 0 {
		return fmt.Errorf("no Mermaid inputs in %s", filepath.Join(inputs, "mermaid"))
	}
	for _, file := range files {
		name := strings.TrimSuffix(filepath.Base(file), ".json")
		fmt.Fprintf(os.Stderr, "tala-oracle: mermaid %s\n", name)
		if err := writeMermaidCase(ctx, file, name, out); err != nil {
			return fmt.Errorf("mermaid %s: %w", name, err)
		}
	}
	return nil
}

func writeMermaidCase(ctx context.Context, file, name, out string) error {
	data, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	laidOut, err := d2talalayout.OracleMermaidLayout(ctx, graph, defaultSeeds)
	if err != nil {
		return err
	}
	golden, err := goldenBytes(ctx, laidOut)
	if err != nil {
		return err
	}
	if err := writeFile(filepath.Join(out, "mermaid", name+".input.json"), data); err != nil {
		return err
	}
	return writeFile(filepath.Join(out, "mermaid", name+".json"), golden)
}
