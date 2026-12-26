/** AST and scanning helpers used by extensions without loading a diagram parser. */
export { callbackArgs, nodeId, type AstNode } from './ast.ts';
export { COLON, LBRACE } from './char-codes.ts';
export { isBlank } from './word-space.ts';
export { lineEnd, newlineAt, scanWhile } from './scanner.ts';
