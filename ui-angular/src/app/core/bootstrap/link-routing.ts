import { isSettingsTakeover } from "@ui/app-navigation.ts";
import type { MountedApplicationShell } from "@ui/app/context-types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { startLinkReaderRouting } from "@ui/app/link-reader-routing.ts";
import { startMcpAppRouting } from "@ui/app/mcp-app-link-routing.ts";
import {
  prepareNativeUpdateFallback,
  startNativeLinkRouting,
} from "@ui/app/native-link-routing.ts";
import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { isGitHubHost } from "@ui/components/github-link-eligibility.ts";

/**
 * Sends clicks on links to the right place: MCP app pages, the link reader panel, the browser panel
 * or the native host. The link reader only serves links inside an `openclaw-app-shell` element.
 */
export function startLinkRouting(
  context: Pick<
    ApplicationContext,
    "basePath" | "gateway" | "navigate" | "overlays" | "router" | "theme"
  >,
  options: { signal: AbortSignal; shell: () => MountedApplicationShell | null },
): () => void {
  const { gateway, overlays, theme } = context;
  const shellConnected = () => options.shell()?.element.isConnected === true;
  const shouldOpenExternally = (hostname: string): boolean => {
    const { openGitHubLinksExternally, openLinksExternally } = theme.settings;
    const isGitHub =
      isGitHubHost(hostname) ||
      gateway.snapshot.pluginCapabilities?.controlUiLinkReaders?.some(
        (reader) => reader.pluginId === "github" && reader.linkReader.hosts.includes(hostname),
      );
    return openGitHubLinksExternally !== undefined && isGitHub
      ? openGitHubLinksExternally
      : openLinksExternally === true;
  };
  const onSettingsPage = () => {
    const { matches, pendingMatches, location } = context.router.getState();
    // The open page stays on screen until the next one is ready.
    const match = matches[0] ?? pendingMatches[0];
    return isSettingsTakeover(
      match?.routeId,
      gateway.snapshot.hello?.controlUiTabs,
      match?.location ?? location ?? undefined,
      context.basePath,
    );
  };

  const routings = [
    startMcpAppRouting({ navigate: (route, target) => context.navigate(route, target) }),
    startLinkReaderRouting(() => gateway.snapshot, { shouldOpenExternally }),
    startNativeLinkRouting({
      signal: options.signal,
      shouldOpenExternally: (hostname) =>
        theme.settings.openLinksExternally === true || shouldOpenExternally(hostname),
      canPresentBrowserPanel: () => shellConnected() && !onSettingsPage(),
      prepareNativeUpdateFallback: () => prepareNativeUpdateFallback(overlays),
      shouldOpenInControlUiBrowser: () =>
        loadSettings().openLinksInControlUiBrowser === true &&
        isBrowserPanelAvailable(gateway.snapshot) &&
        shellConnected(),
    }),
  ];
  return () => {
    for (const routing of routings) {
      routing.dispose();
    }
  };
}
