// Minimal test shim so these files run under both `deno test` and jest
// without runtime-specific imports.
type TestFn = () => void | Promise<void>;
const runtime = globalThis as unknown as {
  Deno?: { test: (name: string, fn: TestFn) => void };
  it?: (name: string, fn: TestFn) => void;
};

export const test = (name: string, fn: TestFn) =>
  runtime.Deno ? runtime.Deno.test(name, fn) : runtime.it!(name, fn);

export function assertEquals(actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`Expected ${e}\n     got ${a}`);
}
