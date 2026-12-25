import type { PluginInstallRequest } from "@ui/lib/plugins/index.ts";
import type { PluginInstallPolicyWarningDetails } from "@ui/pages/plugins/install-policy-warning.ts";

export type PluginRowMessage = {
  kind: "error" | "warning" | "info";
  text: string;
  link?: { href: string; text: string };
  savedInstall?: string;
  installPolicyWarning?: {
    details: PluginInstallPolicyWarningDetails;
    request: PluginInstallRequest;
  };
};

export function pluginRowKey(pluginId: string): string {
  return `plugin:${pluginId}`;
}
