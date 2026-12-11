// Type-like names are PascalCase, without an `I` prefix: five findings.
export interface IShape {
  readonly id: string;
}
export type shape_kind = 'a' | 'b';
export class lowerClass {}
export interface Box<t> {
  readonly value: t;
}
export interface Edge_Line {
  readonly id: string;
}
