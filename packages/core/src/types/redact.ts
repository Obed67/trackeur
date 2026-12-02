export interface RedactOptions {
  readonly enabled?: boolean;
  readonly keys?: readonly string[];
  readonly replacement?: string;
}
