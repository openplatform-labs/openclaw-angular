/** The parameters of an address that belong to the plugin: `p.card=1` is its `card`. */
export function pluginPageParams(search: string): Readonly<Record<string, string>> {
  return Object.fromEntries(
    [...new URLSearchParams(search)]
      .filter(([key]) => key.startsWith("p."))
      .map(([key, value]) => [key.slice(2), value]),
  );
}

/** For `computed`: a change of the hash alone tells the plugin nothing. */
export const samePluginPageParams = (
  previous: Readonly<Record<string, string>>,
  next: Readonly<Record<string, string>>,
): boolean => JSON.stringify(previous) === JSON.stringify(next);
