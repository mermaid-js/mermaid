// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from d2 (lib/shape/outline_test.go), Copyright 2022 Terrastruct Inc.

package main

// Vectors for d2's shape code as TALA runs it (#1477, review of #1501):
// unrounded geo.ComputeIntersections (a cubic Bezier against a segment) and
// (geo.Ellipse).Intersections results, and shape.TraceToShapeBorder over
// every shape type. The trace's rounding hides last-bit differences, so the
// unrounded intersections are what pin the cubic solver's math (Pow, Acos,
// Cos) to Go's pure-Go code. Everything comes from one seeded stream; nothing
// is read from a map.

import (
	"math"
	"math/rand"

	"github.com/d2lang/d2/lib/geo"
	"github.com/d2lang/d2/lib/shape"
)

// talaShape wraps a d2 shape the way TALA's nodeshape.Shape does: by
// embedding the shape.Shape interface, which promotes only the interface's
// methods. d2's unexported border tracer is therefore not reached, and
// TraceToShapeBorder searches Perimeter(), as it does for TALA.
type talaShape struct {
	shape.Shape
}

// shapeTypes are the types the port knows (nodeshape's), and the empty one.
var shapeTypes = []string{
	shape.SQUARE_TYPE, shape.REAL_SQUARE_TYPE, shape.PARALLELOGRAM_TYPE, shape.DOCUMENT_TYPE,
	shape.CYLINDER_TYPE, shape.QUEUE_TYPE, shape.PAGE_TYPE, shape.PACKAGE_TYPE, shape.STEP_TYPE,
	shape.CALLOUT_TYPE, shape.STORED_DATA_TYPE, shape.PERSON_TYPE, shape.C4_PERSON_TYPE,
	shape.DIAMOND_TYPE, shape.OVAL_TYPE, shape.CIRCLE_TYPE, shape.HEXAGON_TYPE, shape.CLOUD_TYPE,
	shape.TABLE_TYPE, shape.CLASS_TYPE, shape.TEXT_TYPE, shape.CODE_TYPE, shape.IMAGE_TYPE, "",
}

func shapeVectors() []byte {
	r := rand.New(rand.NewSource(1477))
	var l lines
	l.raw("{\"bezier\":")
	l.items(bezierCases(r))
	l.raw(",\n\"ellipse\":")
	l.items(ellipseCases(r))
	l.raw(",\n\"traces\":")
	l.items(traceCases(r))
	l.raw("}\n")
	return []byte(l.b.String())
}

// coordinate is a value at one of several scales and precisions: whole,
// halves, thirds and full fractions.
func shapeCoordinate(r *rand.Rand, span float64) float64 {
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

func pointsBits(points []*geo.Point) []string {
	out := []string{}
	for _, p := range points {
		out = append(out, bits(p.X), bits(p.Y))
	}
	return out
}

// bezierCase draws a cubic and a segment: most segments cross the curve at a
// point on it, some are tangent-like (short and near it), some miss; some
// cubics are degenerate (collinear or repeated control points).
func bezierCase(r *rand.Rand) (px, py, lx, ly []float64) {
	span := []float64{4, 60, 600, 4000}[r.Intn(4)]
	px, py = make([]float64, 4), make([]float64, 4)
	for i := range 4 {
		px[i], py[i] = shapeCoordinate(r, span), shapeCoordinate(r, span)
	}
	switch r.Intn(6) {
	case 0: // collinear control points
		for i := 1; i < 3; i++ {
			t := r.Float64()
			px[i], py[i] = px[0]+t*(px[3]-px[0]), py[0]+t*(py[3]-py[0])
		}
	case 1: // repeated control points
		px[1], py[1] = px[0], py[0]
		if r.Intn(2) == 0 {
			px[2], py[2] = px[3], py[3]
		}
	case 2: // a flat cubic: all on one horizontal or vertical line
		if r.Intn(2) == 0 {
			py[1], py[2], py[3] = py[0], py[0], py[0]
		} else {
			px[1], px[2], px[3] = px[0], px[0], px[0]
		}
	}
	curve := geo.NewBezierCurve([]*geo.Point{
		geo.NewPoint(px[0], py[0]), geo.NewPoint(px[1], py[1]), geo.NewPoint(px[2], py[2]), geo.NewPoint(px[3], py[3]),
	})
	var a, b *geo.Point
	switch r.Intn(5) {
	case 0, 1: // through a point of the curve, from a random direction
		at := curve.At(r.Float64())
		angle := r.Float64() * 2 * math.Pi
		length := span * (0.1 + r.Float64())
		dx, dy := math.Cos(angle)*length, math.Sin(angle)*length
		a, b = geo.NewPoint(at.X-dx, at.Y-dy), geo.NewPoint(at.X+dx, at.Y+dy)
	case 2: // horizontal or vertical through a point of the curve
		at := curve.At(r.Float64())
		length := span * (0.1 + r.Float64())
		if r.Intn(2) == 0 {
			a, b = geo.NewPoint(at.X-length, at.Y), geo.NewPoint(at.X+length, at.Y)
		} else {
			a, b = geo.NewPoint(at.X, at.Y-length), geo.NewPoint(at.X, at.Y+length)
		}
	case 3: // between two points of the curve: often two or three roots
		p, q := curve.At(r.Float64()), curve.At(r.Float64())
		a, b = geo.NewPoint(2*p.X-q.X, 2*p.Y-q.Y), geo.NewPoint(2*q.X-p.X, 2*q.Y-p.Y)
	default: // anywhere
		a, b = geo.NewPoint(shapeCoordinate(r, span), shapeCoordinate(r, span)), geo.NewPoint(shapeCoordinate(r, span), shapeCoordinate(r, span))
	}
	return px, py, []float64{a.X, b.X}, []float64{a.Y, b.Y}
}

// bezierCases: control points, segment and Go's unrounded intersections.
func bezierCases(r *rand.Rand) []any {
	var cases []any
	for range 3000 {
		px, py, lx, ly := bezierCase(r)
		row := []string{}
		for _, v := range [][]float64{px, py, lx, ly} {
			for _, f := range v {
				row = append(row, bits(f))
			}
		}
		row = append(row, pointsBits(geo.ComputeIntersections(px, py, lx, ly))...)
		cases = append(cases, row)
	}
	return cases
}

// ellipseCases: center, radii, segment and Go's intersections, all of them.
func ellipseCases(r *rand.Rand) []any {
	var cases []any
	for range 2000 {
		span := []float64{4, 60, 600, 4000}[r.Intn(4)]
		center := geo.NewPoint(shapeCoordinate(r, span), shapeCoordinate(r, span))
		rx, ry := math.Abs(shapeCoordinate(r, span))/2, math.Abs(shapeCoordinate(r, span))/2
		switch r.Intn(8) {
		case 0:
			ry = rx // a circle
		case 1:
			rx = 0 // no ellipse
		}
		var a, b *geo.Point
		switch r.Intn(5) {
		case 0: // vertical
			x := center.X + (r.Float64()*2.4-1.2)*rx
			if r.Intn(3) == 0 {
				x = center.X + []float64{-rx, rx, 0}[r.Intn(3)]
			}
			a, b = geo.NewPoint(x, center.Y-2*ry-1), geo.NewPoint(x, center.Y+2*ry+1)
		case 1: // horizontal
			y := center.Y + (r.Float64()*2.4-1.2)*ry
			a, b = geo.NewPoint(center.X-2*rx-1, y), geo.NewPoint(center.X+2*rx+1, y)
		case 2, 3: // through the inside
			angle := r.Float64() * 2 * math.Pi
			inside := geo.NewPoint(center.X+(r.Float64()-0.5)*rx, center.Y+(r.Float64()-0.5)*ry)
			length := 2*math.Max(rx, ry) + 1
			a = geo.NewPoint(inside.X-math.Cos(angle)*length, inside.Y-math.Sin(angle)*length)
			b = geo.NewPoint(inside.X+math.Cos(angle)*length, inside.Y+math.Sin(angle)*length)
		default:
			a, b = geo.NewPoint(shapeCoordinate(r, span), shapeCoordinate(r, span)), geo.NewPoint(shapeCoordinate(r, span), shapeCoordinate(r, span))
		}
		e := geo.NewEllipse(center, rx, ry)
		row := []string{bits(center.X), bits(center.Y), bits(rx), bits(ry), bits(a.X), bits(a.Y), bits(b.X), bits(b.Y)}
		row = append(row, pointsBits(e.Intersections(geo.Segment{Start: a, End: b}))...)
		cases = append(cases, row)
	}
	return cases
}

// traceBox is a box with fractional coordinates, including the small sizes
// for which the outlines change shape, as d2's outline_test.go draws them.
func traceBox(r *rand.Rand) *geo.Box {
	size := func() float64 {
		switch r.Intn(4) {
		case 0:
			return float64(1 + r.Intn(60))
		case 1:
			return r.Float64() * 400
		default:
			return float64(20 + r.Intn(300))
		}
	}
	divisor := func() float64 { return []float64{1, 2, 4, 3}[r.Intn(4)] }
	tl := geo.NewPoint(math.Round(r.Float64()*2000-500)/divisor(), math.Round(r.Float64()*2000-500)/divisor())
	return geo.NewBox(tl, size(), size())
}

// tracePoints is a point on the box's border and a previous point of a route
// ending there: outside, inside, aligned on one axis, or towards the top
// part of the box, where a person's and a C4 person's head is.
func tracePoints(r *rand.Rand, box *geo.Box) (rect, prev *geo.Point) {
	tl := box.TopLeft
	along := func(length float64) float64 {
		switch r.Intn(4) {
		case 0:
			return 0
		case 1:
			return length
		case 2:
			return math.Round(r.Float64() * length)
		default:
			return r.Float64() * length
		}
	}
	switch r.Intn(5) {
	case 0:
		rect = geo.NewPoint(tl.X+along(box.Width), tl.Y)
	case 1:
		rect = geo.NewPoint(tl.X+along(box.Width), tl.Y+box.Height)
	case 2:
		rect = geo.NewPoint(tl.X, tl.Y+along(box.Height))
	case 3:
		rect = geo.NewPoint(tl.X+box.Width, tl.Y+along(box.Height))
	default:
		rect = geo.NewPoint(tl.X+along(box.Width), tl.Y)
		if r.Intn(2) == 0 {
			rect = geo.NewPoint(tl.X+[]float64{0, box.Width}[r.Intn(2)], tl.Y+r.Float64()*box.Height*0.5)
		}
	}
	switch r.Intn(5) {
	case 0:
		prev = geo.NewPoint(rect.X, rect.Y+(r.Float64()-0.5)*600)
	case 1:
		prev = geo.NewPoint(rect.X+(r.Float64()-0.5)*600, rect.Y)
	case 2:
		prev = geo.NewPoint(tl.X+r.Float64()*box.Width, tl.Y+r.Float64()*box.Height)
	case 3:
		prev = box.Center()
	default:
		prev = geo.NewPoint(rect.X+math.Round((r.Float64()-0.5)*800), rect.Y+math.Round((r.Float64()-0.5)*800))
	}
	return rect, prev
}

// traceCases: type, box, border point and previous point, Go's result and
// the border point after the call (TraceToShapeBorder may cut it to float32
// in place). Traces that leave the point where it was are kept for one in
// eight boxes only, so most rows move the point.
func traceCases(r *rand.Rand) []any {
	var cases []any
	for i := range 450 {
		box := traceBox(r)
		for _, shapeType := range shapeTypes {
			rect, prev := tracePoints(r, box)
			row := []any{shapeType}
			for _, f := range []float64{box.TopLeft.X, box.TopLeft.Y, box.Width, box.Height, rect.X, rect.Y, prev.X, prev.Y} {
				row = append(row, bits(f))
			}
			before := *rect
			got := shape.TraceToShapeBorder(talaShape{shape.NewShape(shapeType, box)}, rect, prev)
			if *got == before && i%8 != 0 {
				continue
			}
			for _, f := range []float64{got.X, got.Y, rect.X, rect.Y} {
				row = append(row, bits(f))
			}
			cases = append(cases, row)
		}
	}
	return cases
}
