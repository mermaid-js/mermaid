// Mermaid's own code, under the MIT License: see the repository's LICENSE.

package main

import (
	"cmp"
	"fmt"
	"math"
	"math/rand"
	"slices"
	"sort"
	"strconv"
)

// sortCase is one sort of records that tie on their keys: Go's sorts are not
// stable, so the ids after the sort show the algorithm's every swap.
type sortCase struct {
	Name string `json:"name"`
	Keys []int  `json:"keys"`
	IDs  []int  `json:"ids"`
}

// floatSortCase is one slices.Sort of floats with NaN and signed zeros, which
// compare equal to each other; the values are IEEE 754 bits.
type floatSortCase struct {
	Name   string   `json:"name"`
	Input  []string `json:"input"`
	Output []string `json:"output"`
}

var sortLengths = []int{0, 1, 2, 5, 12, 13, 20, 49, 50, 51, 100, 257, 1000}

// sortPatterns make keys for n records: random keys from small and large
// ranges, sorted and reversed runs with ties, distinct decreasing keys (which
// make pdqsort's pivot choice see a decreasing run and reverse it), organ
// pipe, sawtooth, all equal, and McIlroy's adversary, whose keys are chosen
// while pdqsort runs so that its pivots stay bad until it falls back to
// heapsort.
var sortPatterns = []struct {
	name string
	keys func(r *rand.Rand, n int) []int
}{
	{"random2", func(r *rand.Rand, n int) []int { return randomKeys(r, n, 2) }},
	{"random10", func(r *rand.Rand, n int) []int { return randomKeys(r, n, 10) }},
	{"randomN", func(r *rand.Rand, n int) []int { return randomKeys(r, n, max(n, 1)) }},
	{"sorted", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(i int) int { return i / 3 }) }},
	{"reversed", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(i int) int { return (n - i) / 3 }) }},
	{"organPipe", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(i int) int { return min(i, n-i) }) }},
	{"sawtooth", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(i int) int { return i % 7 }) }},
	{"equal", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(int) int { return 4 }) }},
	{"decreasing", func(_ *rand.Rand, n int) []int { return patternKeys(n, func(i int) int { return n - i }) }},
	{"adversary", func(_ *rand.Rand, n int) []int { return adversaryKeys(n) }},
}

// adversaryKeys is McIlroy's "A Killer Adversary for Quicksort" (1999) against
// slices.SortFunc: every item starts as "gas"; a comparison of two gas items
// freezes one of them to the next solid value, preferring the candidate pivot.
// The values it ends with make the same sort take the same, worst, path.
func adversaryKeys(n int) []int {
	gas := n
	vals := make([]int, n)
	for i := range vals {
		vals[i] = gas
	}
	solid, candidate := 0, 0
	freeze := func(x int) {
		vals[x] = solid
		solid++
	}
	items := make([]int, n)
	for i := range items {
		items[i] = i
	}
	slices.SortFunc(items, func(x, y int) int {
		if vals[x] == gas && vals[y] == gas {
			if x == candidate {
				freeze(x)
			} else {
				freeze(y)
			}
		}
		if vals[x] == gas {
			candidate = x
		} else if vals[y] == gas {
			candidate = y
		}
		return cmp.Compare(vals[x], vals[y])
	})
	return vals
}

// inconsistent is a comparison that is not an order: it depends on both
// records in a way no ranking satisfies. Only Go's exact algorithm gives
// Go's result with it.
func inconsistent(a, b record) int {
	if (a.key*7+b.key*3+a.id)%5 < 2 {
		return -1
	}
	return 1
}

func randomKeys(r *rand.Rand, n, k int) []int {
	keys := make([]int, n)
	for i := range keys {
		keys[i] = r.Intn(k)
	}
	return keys
}

func patternKeys(n int, key func(int) int) []int {
	keys := make([]int, n)
	for i := range keys {
		keys[i] = key(i)
	}
	return keys
}

type record struct{ key, id int }

// sortVectors sorts each case with slices.SortFunc, which TALA's xsort.Func
// calls, and checks that sort.Slice, which the WebAssembly variant of xsort
// calls, leaves the same order.
func sortVectors() []byte {
	r := rand.New(rand.NewSource(7))
	var cases []any
	for _, pattern := range sortPatterns {
		for _, n := range sortLengths {
			keys := pattern.keys(r, n)
			records := make([]record, n)
			for i, key := range keys {
				records[i] = record{key: key, id: i}
			}
			viaSlice := slices.Clone(records)
			slices.SortFunc(records, func(a, b record) int { return cmp.Compare(a.key, b.key) })
			sort.Slice(viaSlice, func(i, j int) bool { return viaSlice[i].key < viaSlice[j].key })
			ids := make([]int, n)
			for i, rec := range records {
				ids[i] = rec.id
				if viaSlice[i].id != rec.id {
					fail(fmt.Errorf("sort.Slice and slices.SortFunc differ on %s/%d", pattern.name, n))
				}
			}
			cases = append(cases, sortCase{Name: pattern.name + "/" + strconv.Itoa(n), Keys: keys, IDs: ids})
		}
	}
	var stableCases, inconsistentCases []any
	for _, n := range sortLengths {
		keys := randomKeys(r, n, max(n/4, 1))
		records := make([]record, n)
		for i, key := range keys {
			records[i] = record{key: key, id: i}
		}
		stable := slices.Clone(records)
		viaSlice := slices.Clone(records)
		slices.SortStableFunc(stable, func(a, b record) int { return cmp.Compare(a.key, b.key) })
		sort.SliceStable(viaSlice, func(i, j int) bool { return viaSlice[i].key < viaSlice[j].key })
		if !slices.Equal(stable, viaSlice) {
			fail(fmt.Errorf("sort.SliceStable and slices.SortStableFunc differ at %d", n))
		}
		stableCases = append(stableCases, sortCase{Name: "stable/" + strconv.Itoa(n), Keys: keys, IDs: idsOf(stable)})
		unstable := slices.Clone(records)
		slices.SortFunc(unstable, inconsistent)
		stableOdd := slices.Clone(records)
		slices.SortStableFunc(stableOdd, inconsistent)
		inconsistentCases = append(inconsistentCases,
			sortCase{Name: "inconsistent/SortFunc/" + strconv.Itoa(n), Keys: keys, IDs: idsOf(unstable)},
			sortCase{Name: "inconsistent/SortStableFunc/" + strconv.Itoa(n), Keys: keys, IDs: idsOf(stableOdd)})
	}
	values := []float64{math.NaN(), math.Copysign(0, -1), 0, 1, -1, 2.5}
	var floats []any
	for _, n := range []int{8, 13, 60, 300} {
		input := make([]float64, n)
		for i := range input {
			input[i] = values[r.Intn(len(values))]
		}
		output := slices.Clone(input)
		slices.Sort(output)
		floats = append(floats, floatSortCase{Name: "floats/" + strconv.Itoa(n), Input: bitsOf(input), Output: bitsOf(output)})
	}
	var l lines
	l.raw("{\n\"cases\": ")
	l.items(cases)
	l.raw(",\n\"stable\": ")
	l.items(stableCases)
	l.raw(",\n\"inconsistent\": ")
	l.items(inconsistentCases)
	l.raw(",\n\"floats\": ")
	l.items(floats)
	l.raw("\n}\n")
	return []byte(l.b.String())
}

func idsOf(records []record) []int {
	ids := make([]int, len(records))
	for i, rec := range records {
		ids[i] = rec.id
	}
	return ids
}

func bitsOf(values []float64) []string {
	out := make([]string, len(values))
	for i, v := range values {
		out[i] = bits(v)
	}
	return out
}
