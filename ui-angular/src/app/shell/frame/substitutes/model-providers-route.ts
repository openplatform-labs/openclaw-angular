/**
 * Replaces ui/src/pages/model-providers/route.ts for the shell owners of ui/src, which only ask
 * this. The page itself is in src/app/pages/model-providers.
 */
export function modelProvidersFirstRun(search: string): boolean {
  return ["1", "explicit"].includes(new URLSearchParams(search).get("firstRun") ?? "");
}
