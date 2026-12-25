import type { NativeChromeExtensionSetupResult } from "@ui/app/native-chrome-setup.ts";
import type { LegacyChromeInstallResult } from "@ui/app/native-device-settings.ts";

export type ChromeSetupReport =
  | { readonly kind: "idle" | "running" | "failed" }
  | { readonly kind: "done"; readonly result: NativeChromeExtensionSetupResult }
  /** From an app that can only install, and does not know if Chrome is connected. */
  | { readonly kind: "legacy"; readonly installation: LegacyChromeInstallResult };

/** An i18n key with its values. */
export type ChromeSetupLine = { readonly key: string; readonly params?: Record<string, string> };

const line = (name: string, params?: Record<string, string>): ChromeSetupLine => ({
  key: `configPage.deviceSettings.chromeExtension${name}`,
  params,
});

export function describeChromeSetup(report: ChromeSetupReport): ChromeSetupLine[] {
  switch (report.kind) {
    case "idle":
      return [];
    case "running":
      return [line("Preparing")];
    case "failed":
      return [line("Failed")];
    case "legacy":
      return describeLegacy(report.installation);
    case "done":
      return describeResult(report.result);
  }
}

type Installation = Pick<LegacyChromeInstallResult, "installedProfiles" | "discoveredProfiles">;

const isInstalled = ({ installedProfiles, discoveredProfiles }: Installation) =>
  (installedProfiles ?? discoveredProfiles) > 0;

function describeInstallation(installation: Installation): ChromeSetupLine[] {
  if (!isInstalled(installation)) {
    return [line(installation.installedProfiles === undefined ? "Unknown" : "NotInstalled")];
  }
  return installation.discoveredProfiles === 0
    ? [line("Detected"), line("EnableHint")]
    : [line("Detected")];
}

function describeResult(result: NativeChromeExtensionSetupResult): ChromeSetupLine[] {
  const { hostname, profile, relayPort } = result.target;
  const lines = [
    ...describeInstallation(result.installation),
    line(`Phases.${result.phase}`),
    line("Target", { hostname, profile, port: String(relayPort) }),
  ];
  if (result.nextAction !== "none") {
    lines.push(line(`NextActions.${result.nextAction}`));
  }
  if (result.connection.state === "connected") {
    lines.push(line("TabsHint"));
  }
  return lines;
}

function describeLegacy(installation: LegacyChromeInstallResult): ChromeSetupLine[] {
  const lines = describeInstallation(installation);
  if (!installation.nativeHostRegistered) {
    return [...lines, line("Failed")];
  }
  lines.push(line("Phases.waiting_for_connection"));
  if (!isInstalled(installation)) {
    const next =
      installation.installedProfiles === undefined
        ? "StatusUnsupported"
        : "NextActions.install_from_store";
    lines.push(line(installation.installRequested ? "NextActions.open_chrome" : next));
  }
  return lines;
}
