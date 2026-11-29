// Mermaid's own code, under the MIT License: see the repository's LICENSE.

//go:build taloracle_pin

// This file never builds. It imports d2's TALA package so that go.mod keeps
// the d2 requirement, which pins the TALA source the oracle runs.
package main

import _ "github.com/d2lang/d2/d2layouts/d2talalayout"
