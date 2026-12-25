import { pluginTabForLocation, pluginTabKey, pluginTabRefFromSearch } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";

/**
 * Replaces ui/src/pages/plugin/route.tsx for the shell owners of ui/src, which only need the title
 * of the open plugin page.
 */
export function pluginPageLabel(
  context: Pick<ApplicationContext, "basePath" | "gateway" | "plugins">,
  location: { search: string; pathname: string } | undefined,
): string | undefined {
  const key = pluginTabKey(
    pluginTabRefFromSearch(location?.search ?? "", location?.pathname, context.basePath),
  );
  return (
    context.plugins.registrations("pages").find((entry) => entry.key === key)?.value.label ||
    pluginTabForLocation(context.gateway.snapshot.hello?.controlUiTabs, location, context.basePath)
      ?.label
  );
}
