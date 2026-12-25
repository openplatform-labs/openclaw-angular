/** The two packages of a running app are not installed, and SourceMcpAppView does without them. */
export function createMcpAppView(): never {
  throw new Error("The board tests run no app.");
}
