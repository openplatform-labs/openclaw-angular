/** What runs an app has tests of its own in shared/mcp-app. SourceMcpAppView does without it. */
export function createMcpAppView(): never {
  throw new Error("The board tests run no app.");
}
