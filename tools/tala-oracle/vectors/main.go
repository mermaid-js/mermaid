// Mermaid's own code, under the MIT License: see the repository's LICENSE.

// Command vectors writes test vectors for Go's math/rand (v1) and for the
// math functions TALA calls. The oracle builds it for js/wasm, where Go's
// math package runs its pure-Go code and no multiply-add is fused (see the
// README). Integers that may exceed 2^53 are decimal strings. Floats are the
// 16 hex digits of their IEEE 754 bits, so NaN, infinities and -0 survive.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

func main() {
	out := flag.String("out", "", "output folder")
	flag.Parse()
	if *out == "" {
		fail(fmt.Errorf("-out is required"))
	}
	if err := os.MkdirAll(*out, 0o755); err != nil {
		fail(err)
	}
	if err := os.WriteFile(filepath.Join(*out, "rand.json"), randVectors(), 0o644); err != nil {
		fail(err)
	}
	if err := os.WriteFile(filepath.Join(*out, "math.json"), mathVectors(), 0o644); err != nil {
		fail(err)
	}
	if err := os.WriteFile(filepath.Join(*out, "sort.json"), sortVectors(), 0o644); err != nil {
		fail(err)
	}
	if err := os.WriteFile(filepath.Join(*out, "shape.json"), shapeVectors(), 0o644); err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "vectors:", err)
	os.Exit(1)
}

func bits(f float64) string { return fmt.Sprintf("%016x", math.Float64bits(f)) }

// lines writes a JSON document whose array members sit one per line.
type lines struct{ b strings.Builder }

func (l *lines) raw(s string) { l.b.WriteString(s) }

func (l *lines) value(v any) {
	data, err := json.Marshal(v)
	if err != nil {
		fail(err)
	}
	l.b.Write(data)
}

func (l *lines) items(items []any) {
	l.raw("[\n")
	for i, item := range items {
		if i > 0 {
			l.raw(",\n")
		}
		l.value(item)
	}
	l.raw("\n]")
}

// randSeeds covers the seeding rules of rngSource.Seed: zero, negative
// values, values beyond int32, the extremes, D2's default seeds, TALA's test
// seed and two of its regression seeds.
var randSeeds = []int64{
	0, 1, 2, 3, 42, 123, -1, -123456789,
	1<<31 - 1, 1 << 31, 1 << 62, math.MaxInt64, math.MinInt64,
	4397197029139916149, 9034163656351675339,
}

// longSeeds also get a long Int63 sequence: rngSource has 607 words of state,
// so 1500 values wrap its indexes twice.
var longSeeds = []int64{1, 123, -1, 4397197029139916149}

var intnBounds = []int{1, 2, 3, 5, 7, 10, 64, 100, 1000, 1 << 20, 1<<31 - 1, 1 << 31, 1 << 40, 1_000_000_000_000_000}
var int31nBounds = []int32{1, 2, 3, 7, 1000, 1 << 16, 1<<31 - 1}
var int63nBounds = []int64{1, 3, 1 << 31, 1<<53 + 1, 1<<62 + 3, math.MaxInt64}
var permSizes = []int{0, 1, 2, 3, 5, 10, 33}

type stream struct {
	Seed   string `json:"seed"`
	Op     string `json:"op"`
	Arg    string `json:"arg,omitempty"`
	Values any    `json:"values"`
}

func seedText(seed int64) string { return strconv.FormatInt(seed, 10) }

func int63s(r *rand.Rand, count int) []string {
	values := make([]string, count)
	for i := range values {
		values[i] = strconv.FormatInt(r.Int63(), 10)
	}
	return values
}

func seedStreams(seed int64) []any {
	s := seedText(seed)
	newRand := func() *rand.Rand { return rand.New(rand.NewSource(seed)) }
	streams := []any{stream{Seed: s, Op: "Int63", Values: int63s(newRand(), 20)}}
	r := newRand()
	uint64s := make([]string, 20)
	for i := range uint64s {
		uint64s[i] = strconv.FormatUint(r.Uint64(), 10)
	}
	streams = append(streams, stream{Seed: s, Op: "Uint64", Values: uint64s})
	r = newRand()
	int31s := make([]int32, 20)
	for i := range int31s {
		int31s[i] = r.Int31()
	}
	streams = append(streams, stream{Seed: s, Op: "Int31", Values: int31s})
	for _, n := range intnBounds {
		r := newRand()
		values := make([]int, 20)
		for i := range values {
			values[i] = r.Intn(n)
		}
		streams = append(streams, stream{Seed: s, Op: "Intn", Arg: strconv.Itoa(n), Values: values})
	}
	for _, n := range int31nBounds {
		r := newRand()
		values := make([]int32, 20)
		for i := range values {
			values[i] = r.Int31n(n)
		}
		streams = append(streams, stream{Seed: s, Op: "Int31n", Arg: strconv.Itoa(int(n)), Values: values})
	}
	for _, n := range int63nBounds {
		r := newRand()
		values := make([]string, 20)
		for i := range values {
			values[i] = strconv.FormatInt(r.Int63n(n), 10)
		}
		streams = append(streams, stream{Seed: s, Op: "Int63n", Arg: strconv.FormatInt(n, 10), Values: values})
	}
	r = newRand()
	floats := make([]string, 50)
	for i := range floats {
		floats[i] = bits(r.Float64())
	}
	streams = append(streams, stream{Seed: s, Op: "Float64", Values: floats})
	// Perm and Shuffle: one stream each, the sizes in order. Shuffle starts
	// from the identity permutation and swaps elements of a slice.
	r = newRand()
	perms := make([][]int, len(permSizes))
	for i, n := range permSizes {
		perms[i] = r.Perm(n)
	}
	streams = append(streams, stream{Seed: s, Op: "Perm", Arg: sizesText(), Values: perms})
	r = newRand()
	shuffles := make([][]int, len(permSizes))
	for i, n := range permSizes {
		values := make([]int, n)
		for j := range values {
			values[j] = j
		}
		r.Shuffle(n, func(a, b int) { values[a], values[b] = values[b], values[a] })
		shuffles[i] = values
	}
	streams = append(streams, stream{Seed: s, Op: "Shuffle", Arg: sizesText(), Values: shuffles})
	return streams
}

func sizesText() string {
	parts := make([]string, len(permSizes))
	for i, n := range permSizes {
		parts[i] = strconv.Itoa(n)
	}
	return strings.Join(parts, ",")
}

// mixedStep is one call of the mixed script: every method on one stream, in
// a fixed order, as TALA interleaves them.
type mixedStep struct {
	Op    string `json:"op"`
	Arg   string `json:"arg,omitempty"`
	Value any    `json:"value"`
}

func mixedScript(seed int64) []mixedStep {
	r := rand.New(rand.NewSource(seed))
	var steps []mixedStep
	for range 100 {
		steps = append(steps,
			mixedStep{Op: "Intn", Arg: "7", Value: r.Intn(7)},
			mixedStep{Op: "Float64", Value: bits(r.Float64())},
			mixedStep{Op: "Perm", Arg: "4", Value: r.Perm(4)},
		)
		values := []int{0, 1, 2, 3, 4}
		r.Shuffle(len(values), func(a, b int) { values[a], values[b] = values[b], values[a] })
		steps = append(steps,
			mixedStep{Op: "Shuffle", Arg: "5", Value: values},
			mixedStep{Op: "Int31n", Arg: "1000", Value: r.Int31n(1000)},
			mixedStep{Op: "Int63", Value: strconv.FormatInt(r.Int63(), 10)},
			mixedStep{Op: "Intn", Arg: "1099511627776", Value: r.Intn(1 << 40)},
		)
	}
	return steps
}

func randVectors() []byte {
	var l lines
	l.raw(`{"note":"Go math/rand v1. Each stream starts from rand.New(rand.NewSource(seed)). Integers that may exceed 2^53 are decimal strings; Float64 values are IEEE 754 bits in hex.",` + "\n")
	l.raw(`"goos":`)
	l.value(runtime.GOOS)
	l.raw(`,"goarch":`)
	l.value(runtime.GOARCH)
	l.raw(",\n\"streams\":")
	var streams []any
	for _, seed := range randSeeds {
		streams = append(streams, seedStreams(seed)...)
	}
	for _, seed := range longSeeds {
		streams = append(streams, stream{Seed: seedText(seed), Op: "Int63", Arg: "long", Values: int63s(rand.New(rand.NewSource(seed)), 1500)})
	}
	l.items(streams)
	l.raw(",\n\"mixed\":")
	var mixed []any
	for _, seed := range []int64{1, 123} {
		mixed = append(mixed, map[string]any{"seed": seedText(seed), "steps": mixedScript(seed)})
	}
	l.items(mixed)
	l.raw("}\n")
	return []byte(l.b.String())
}

// specials are edge values: signed zeros, infinities, NaN, subnormals, the
// extremes, multiples of Pi, and the thresholds of exp, pow and the
// trigonometric argument reduction.
var specials = []float64{
	0, math.Copysign(0, -1), 1, -1, 0.5, -0.5, 2, -2, 3, -3, 10, 0.1, 1.0 / 3,
	100.5, -100.5, 1e-10, 1e-300, 5e-324, -5e-324, 2.2250738585072014e-308,
	math.MaxFloat64, -math.MaxFloat64, math.Inf(1), math.Inf(-1), math.NaN(),
	math.Pi, math.Pi / 2, math.Pi / 4, -math.Pi, 2 * math.Pi, 1e10, 1e22,
	1 << 29, 1<<30 + 0.5, 1e300, 709.78, 710, -745.1, -746, 1023, 1024, -1074,
	-1075, 0.9999999999999999, 1.0000000000000002, 4503599627370496.5, 9007199254740993,
}

// pairSpecials is the smaller set that two-argument functions take pairwise.
var pairSpecials = []float64{
	0, math.Copysign(0, -1), 1, -1, 0.5, -0.5, 2, -2, 3, 0.1, 1.0 / 3, 10,
	5e-324, math.MaxFloat64, math.Inf(1), math.Inf(-1), math.NaN(), math.Pi,
	1e22, 1e300, -1e300, 1023, 1024, -1074, 0.9999999999999999, 9007199254740993,
}

type mathFunction struct {
	name   string
	unary  func(float64) float64
	binary func(float64, float64) float64
	random func(*rand.Rand) []float64
	// edges are more one-argument cases, added after the random ones so that the cases
	// before them stay as they were.
	edges []float64
}

func uniform(r *rand.Rand, low, high float64) float64 { return low + (high-low)*r.Float64() }

// scaled draws a value of any sign over 2^-60 to 2^60.
func scaled(r *rand.Rand) float64 {
	sign := 1.0
	if r.Intn(2) == 0 {
		sign = -1
	}
	return sign * math.Ldexp(uniform(r, 1, 2), r.Intn(121)-60)
}

// coordinate draws a value in TALA's layout range, sometimes rounded.
func coordinate(r *rand.Rand) float64 {
	v := uniform(r, -2000, 12000)
	if r.Intn(3) == 0 {
		v = math.Round(v)
	}
	return v
}

func mixed(r *rand.Rand) float64 {
	switch r.Intn(3) {
	case 0:
		return scaled(r)
	case 1:
		return coordinate(r)
	default:
		return uniform(r, -1, 1)
	}
}

var mathFunctions = []mathFunction{
	{name: "Hypot", binary: math.Hypot, random: func(r *rand.Rand) []float64 { return []float64{mixed(r), mixed(r)} }},
	{name: "Pow", binary: math.Pow, random: func(r *rand.Rand) []float64 {
		x := mixed(r)
		var y float64
		switch r.Intn(4) {
		case 0:
			y = float64(r.Intn(21) - 10)
		case 1:
			y = float64(r.Intn(21)-10) + 0.5
		case 2:
			x = math.Abs(x)
			y = uniform(r, -10, 10)
		default:
			x = uniform(r, 0, 4)
			y = uniform(r, -300, 300)
		}
		return []float64{x, y}
	}},
	{name: "Atan2", binary: math.Atan2, random: func(r *rand.Rand) []float64 { return []float64{mixed(r), mixed(r)} }},
	{name: "Sin", unary: math.Sin, random: trigArgument},
	{name: "Cos", unary: math.Cos, random: trigArgument},
	{name: "Exp", unary: math.Exp, random: func(r *rand.Rand) []float64 { return []float64{uniform(r, -750, 715)} }},
	{name: "Log", unary: math.Log, random: func(r *rand.Rand) []float64 { return []float64{math.Abs(mixed(r))} }},
	{name: "Log2", unary: math.Log2, random: func(r *rand.Rand) []float64 { return []float64{math.Abs(mixed(r))} }},
	{name: "Acos", unary: math.Acos, random: func(r *rand.Rand) []float64 { return []float64{uniform(r, -1, 1)} }},
	{name: "Mod", binary: math.Mod, random: func(r *rand.Rand) []float64 { return []float64{mixed(r), mixed(r)} }},
	// Nextafter, which routing's proximity marks use (#1475): towards a random value, or
	// towards an infinity.
	{name: "Nextafter", binary: math.Nextafter, random: func(r *rand.Rand) []float64 {
		x := mixed(r)
		switch r.Intn(3) {
		case 0:
			return []float64{x, math.Inf(1)}
		case 1:
			return []float64{x, math.Inf(-1)}
		default:
			return []float64{x, mixed(r)}
		}
	}},
	{name: "Round", unary: math.Round, random: func(r *rand.Rand) []float64 {
		if r.Intn(2) == 0 {
			return []float64{float64(r.Intn(4001)-2000) / 2} // halves: Go rounds them away from zero
		}
		return []float64{mixed(r)}
	}, edges: roundEdges()},
}

// roundEdges are the values at which a rounding that is not Go's goes wrong (review of
// #1509, when the port's Round lost its BigInt): the neighbours of a half and of whole
// numbers, halves up to the last one a double holds (2^52 - 0.5), 2^52 and 2^53 with their
// neighbours, and the smallest and largest magnitudes, each with both signs.
func roundEdges() []float64 {
	positive := []float64{
		math.Nextafter(0.5, 0), 0.5, math.Nextafter(0.5, 1),
		math.Nextafter(1, 0), math.Nextafter(1, 2), math.Nextafter(1.5, 1), 1.5, math.Nextafter(1.5, 2),
		2.5, math.Nextafter(2.5, 2), 3.5, 0.25, 0.75, 1e-320, math.SmallestNonzeroFloat64,
		2.2250738585072014e-308, math.Nextafter(2.2250738585072014e-308, 0),
		1<<31 - 0.5, 1 << 31, 1<<31 + 0.5, 1<<32 + 0.5, 1<<51 - 0.5, 1 << 51, 1<<51 + 0.5,
		1<<52 - 1.5, 1<<52 - 1, 1<<52 - 0.5, 1 << 52, 1<<52 + 1, 1<<52 + 2,
		1<<53 - 1, 1 << 53, 1<<53 + 2, 1 << 62, 1e19, 1e100, math.MaxFloat64, math.Inf(1),
	}
	edges := make([]float64, 0, 2*len(positive)+1)
	for _, x := range positive {
		edges = append(edges, x, -x)
	}
	return append(edges, math.NaN())
}

func trigArgument(r *rand.Rand) []float64 {
	switch r.Intn(3) {
	case 0:
		return []float64{uniform(r, -10*math.Pi, 10*math.Pi)}
	case 1:
		return []float64{scaled(r)}
	default:
		return []float64{uniform(r, -1e12, 1e12)}
	}
}

const randomCases = 400

func mathCases(f mathFunction) [][]string {
	var cases [][]string
	add := func(args ...float64) {
		row := make([]string, 0, len(args)+1)
		for _, a := range args {
			row = append(row, bits(a))
		}
		if f.unary != nil {
			row = append(row, bits(f.unary(args[0])))
		} else {
			row = append(row, bits(f.binary(args[0], args[1])))
		}
		cases = append(cases, row)
	}
	if f.unary != nil {
		for _, x := range specials {
			add(x)
		}
	} else {
		for _, x := range pairSpecials {
			for _, y := range pairSpecials {
				add(x, y)
			}
		}
	}
	// A fixed stream per function, so that adding a function changes no other.
	var seed int64
	for _, c := range f.name {
		seed = seed*31 + int64(c)
	}
	r := rand.New(rand.NewSource(seed))
	for range randomCases {
		add(f.random(r)...)
	}
	for _, x := range f.edges {
		add(x)
	}
	return cases
}

func mathVectors() []byte {
	var l lines
	l.raw(`{"note":"Go math functions. Each case lists the arguments, then the result, as IEEE 754 bits in hex.",` + "\n")
	l.raw(`"goos":`)
	l.value(runtime.GOOS)
	l.raw(`,"goarch":`)
	l.value(runtime.GOARCH)
	l.raw(",\n\"functions\":[\n")
	for i, f := range mathFunctions {
		if i > 0 {
			l.raw(",\n")
		}
		arity := 1
		if f.binary != nil {
			arity = 2
		}
		l.raw(fmt.Sprintf(`{"name":%q,"arity":%d,"cases":`, f.name, arity))
		rows := mathCases(f)
		items := make([]any, len(rows))
		for j, row := range rows {
			items[j] = row
		}
		l.items(items)
		l.raw("}")
	}
	l.raw("\n]}\n")
	return []byte(l.b.String())
}
