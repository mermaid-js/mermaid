// Copyright 2009 The Go Authors. All rights reserved.
// Use of this source code is governed by a BSD-style license that can be found in the NOTICE file.

// Constants of Go 1.27.4 src/math/const.go that are the rounded value of an exact constant
// expression. Go folds these at arbitrary precision, so the JavaScript expression (which
// rounds at every step) can differ by one bit; they are written as the rounded results.

/** `3 * Pi / 4`, rounded once (0x4002d97c7f3321d2). */
export const THREE_PI_4 = 2.356194490192345;

/** `4 / Pi`, rounded once (0x3ff45f306dc9c883). */
export const FOUR_OVER_PI = 1.2732395447351628;

/** `1 / Ln2` (Go's `Log2E`), rounded once (0x3ff71547652b82fe). */
export const LOG2E = 1.4426950408889634;

export const PI = Math.PI;
export const PI_2 = Math.PI / 2;
export const PI_4 = Math.PI / 4;
