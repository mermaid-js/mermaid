// Mermaid's own code, under the MIT License: see the repository's LICENSE.

package main

// The evidence for TALA's label code (#1493): stage records of inputs with the
// label features TALA's own cases lack (`labels/<case>.json`, with the input
// copied beside as `labels/<case>.input.json`), and vectors for the label
// geometry (`vectors/label.json`).

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/engine"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/labelgeom"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/nodeshape"
	"github.com/d2lang/d2/lib/geo"
	"github.com/d2lang/d2/lib/label"
)

// writeLabelCases writes a full stage record, with the routing inputs and route
// search, for each file of `inputs/labels/`, sorted by name. The inputs are
// small, so each record stays small too.
func writeLabelCases(ctx context.Context, inputs, out string) error {
	files, err := filepath.Glob(filepath.Join(inputs, "labels", "*.json"))
	if err != nil {
		return err
	}
	slices.Sort(files)
	if len(files) == 0 {
		return fmt.Errorf("no label inputs in %s", filepath.Join(inputs, "labels"))
	}
	for _, file := range files {
		name := strings.TrimSuffix(filepath.Base(file), ".json")
		fmt.Fprintf(os.Stderr, "tala-oracle: labels %s\n", name)
		if err := writeLabelCase(ctx, testCase{family: "labels", name: name, input: file, seed: talaSeed}, out); err != nil {
			return fmt.Errorf("labels %s: %w", name, err)
		}
	}
	return nil
}

func writeLabelCase(ctx context.Context, c testCase, out string) error {
	data, err := os.ReadFile(c.input)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	stages, err := engine.OracleRunStages(ctx, graph, c.seed, true)
	if err != nil {
		return err
	}
	// The routing snapshots (`ovg`) are left out: the OVG builder reads no label state, so they
	// would only check it again on six more small graphs. `ovgInputs` and `routeSearch` stay.
	for i := range stages {
		stages[i].OVG = nil
	}
	// The instrumented run must end where the plain run ends.
	final, err := goldenBytes(ctx, graph)
	if err != nil {
		return err
	}
	plain, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	if err := engine.OracleRunGolden(ctx, plain, c.seed); err != nil {
		return err
	}
	golden, err := goldenBytes(ctx, plain)
	if err != nil {
		return err
	}
	if !slices.Equal(final, golden) {
		return fmt.Errorf("the stage run of %s differs from its plain run", c.name)
	}
	input := filepath.ToSlash(filepath.Join("labels", c.name+".input.json"))
	if err := writeFile(filepath.Join(out, input), data); err != nil {
		return err
	}
	header, err := json.Marshal(map[string]string{
		"family": c.family,
		"name":   c.name,
		"seed":   fmt.Sprint(c.seed),
		"input":  input,
	})
	if err != nil {
		return err
	}
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	for index, stage := range stages {
		encoded, err := json.Marshal(stage)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, "labels", c.name+".json"), []byte(document.String()))
}

// Label vectors. Floats are the 16 hex digits of their IEEE 754 bits, as in
// the other vector files, so that -0, NaN and the last bit survive.

func hexBits(f float64) string { return fmt.Sprintf("%016x", math.Float64bits(f)) }

func routeBits(route geo.Route) []string {
	bits := make([]string, 0, 2*len(route))
	for _, p := range route {
		bits = append(bits, hexBits(p.X), hexBits(p.Y))
	}
	return bits
}

// scaled is a value at one of several precisions: whole, halves, thirds and
// full fractions.
func scaled(r *rand.Rand, span float64) float64 {
	v := (r.Float64() - 0.5) * span
	switch r.Intn(4) {
	case 0:
		return math.Round(v)
	case 1:
		return math.Round(v*2) / 2
	case 2:
		return math.Round(v*3) / 3
	default:
		return v
	}
}

// vectorRoutes are random polylines of two to six points. Each has a positive
// length and no zero-length first or last segment, so that no point is NaN.
func vectorRoutes(r *rand.Rand, count int) []geo.Route {
	var routes []geo.Route
	for len(routes) < count {
		span := []float64{40, 300, 2000}[r.Intn(3)]
		route := make(geo.Route, 2+r.Intn(5))
		for i := range route {
			route[i] = geo.NewPoint(scaled(r, span), scaled(r, span))
			if i > 0 && r.Intn(4) == 0 {
				// An axis-aligned segment, as routed edges are.
				if r.Intn(2) == 0 {
					route[i].X = route[i-1].X
				} else {
					route[i].Y = route[i-1].Y
				}
			}
		}
		ok := true
		for i := 1; i < len(route); i++ {
			if *route[i] == *route[i-1] {
				ok = false
			}
		}
		if ok {
			routes = append(routes, route)
		}
	}
	return routes
}

// routePositions are every position GetPointOnRoute is called with, and two
// it answers with nil.
var routePositions = []label.Position{
	label.InsideMiddleLeft, label.InsideMiddleCenter, label.InsideMiddleRight,
	label.OutsideTopLeft, label.OutsideTopCenter, label.OutsideTopRight,
	label.OutsideBottomLeft, label.OutsideBottomCenter, label.OutsideBottomRight,
	label.UnlockedTop, label.UnlockedMiddle, label.UnlockedBottom,
	label.OutsideLeftTop, label.Unset,
}

// pointRows: route index, position, stroke width, percentage, width, height,
// then the point's x and y (empty when Go returns nil) and its index.
func pointRows(r *rand.Rand, routes []geo.Route) []any {
	var rows []any
	for index, route := range routes {
		for _, position := range routePositions {
			strokeWidth := []float64{0, 1, 2, 3, 5, 2.5}[r.Intn(6)]
			percentage := []float64{0, 1, 0.5, r.Float64(), r.Float64(), -0.2, 1.3}[r.Intn(7)]
			width := math.Round(r.Float64()*1200) / 10
			height := math.Round(r.Float64()*400) / 10
			if r.Intn(3) == 0 {
				width, height = math.Round(width), math.Round(height)
			}
			point, at := position.GetPointOnRoute(route, strokeWidth, percentage, width, height)
			row := []string{fmt.Sprint(index), position.String(), hexBits(strokeWidth), hexBits(percentage), hexBits(width), hexBits(height), fmt.Sprint(at)}
			if point != nil {
				row = append(row, hexBits(point.X), hexBits(point.Y))
			}
			rows = append(rows, row)
		}
	}
	return rows
}

var arrowheadNames = []string{
	"", "none", "triangle", "arrow", "unfilled-triangle", "line", "filled-diamond", "diamond",
	"cross", "filled-circle", "circle", "filled-box", "box", "cf-one", "cf-many", "cf-one-required",
	"cf-many-required", "unknown",
}

// arrowheadRows: route index, isTarget, the two arrowheads, width, height and
// stroke width (-1 for none), then the top-left point.
func arrowheadRows(r *rand.Rand, routes []geo.Route) []any {
	var rows []any
	for index, route := range routes {
		for k := 0; k < 8; k++ {
			isTarget := k%2 == 1
			source := arrowheadNames[r.Intn(len(arrowheadNames))]
			target := arrowheadNames[r.Intn(len(arrowheadNames))]
			width := math.Round(r.Float64()*1000) / 10
			height := math.Round(r.Float64()*400) / 10
			var strokeWidth *int
			stroke := -1
			if r.Intn(2) == 0 {
				s := []int{0, 1, 2, 3, 4, 6, 10}[r.Intn(7)]
				strokeWidth, stroke = &s, s
			}
			point := labelgeom.ArrowheadTopLeft(route, isTarget, source, target, width, height, strokeWidth)
			rows = append(rows, []string{
				fmt.Sprint(index), fmt.Sprint(isTarget), source, target,
				hexBits(width), hexBits(height), fmt.Sprint(stroke), hexBits(point.X), hexBits(point.Y),
			})
		}
	}
	return rows
}

// tierRows: the positions of each preference tier of each shape type (one box, no
// table columns).
func tierRows() []any {
	var rows []any
	types := []string{
		"Square", "RealSquare", "Parallelogram", "Document", "Cylinder", "Queue", "Page", "Package",
		"Step", "Callout", "StoredData", "Person", "C4Person", "Diamond", "Oval", "Circle", "Hexagon",
		"Cloud", "Table", "Class", "Text", "Code", "Image", "",
	}
	for _, typeName := range types {
		shape, kind, ok := nodeshape.New(typeName, geo.NewBox(geo.NewPoint(0, 0), 100, 50))
		if !ok {
			panic("unknown shape type " + typeName)
		}
		for tier := nodeshape.Good; tier <= nodeshape.Bad; tier++ {
			set := shape.LabelPositionPreferences(tier)
			names := []string{}
			for position := label.Unset; position <= label.UnlockedBottom; position++ {
				if set.Has(position) {
					names = append(names, position.String())
				}
			}
			rows = append(rows, map[string]any{"type": typeName, "kind": kind.String(), "tier": int(tier), "positions": names})
		}
	}
	return rows
}

// writeLabelVectors writes vectors/label.json: `GetPointOnRoute`, d2's arrowhead
// label position as TALA calls it (`labelgeom.ArrowheadTopLeft`) and the label
// position tiers of every shape type.
func writeLabelVectors(out string) error {
	r := rand.New(rand.NewSource(1493))
	routes := vectorRoutes(r, 60)
	var document strings.Builder
	document.WriteString("{\"routes\":[\n")
	for i, route := range routes {
		if i > 0 {
			document.WriteString(",\n")
		}
		data, err := json.Marshal(routeBits(route))
		if err != nil {
			return err
		}
		document.Write(data)
	}
	document.WriteString("\n]")
	for _, section := range []struct {
		name string
		rows []any
	}{
		{"points", pointRows(r, routes)},
		{"arrowheads", arrowheadRows(r, routes)},
		{"tiers", tierRows()},
	} {
		document.WriteString(",\n\"" + section.name + "\":[\n")
		for i, row := range section.rows {
			if i > 0 {
				document.WriteString(",\n")
			}
			data, err := json.Marshal(row)
			if err != nil {
				return err
			}
			document.Write(data)
		}
		document.WriteString("\n]")
	}
	document.WriteString("}\n")
	return writeFile(filepath.Join(out, "vectors", "label.json"), []byte(document.String()))
}
