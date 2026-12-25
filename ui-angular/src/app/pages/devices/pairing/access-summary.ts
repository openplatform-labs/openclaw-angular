import type { DevicePairSetupAccess } from "@ui/lib/device-pair-setup.ts";

/** An i18n key for the access that a device has got, or will get. */
export function accessSummaryKey(access: DevicePairSetupAccess): string {
  if (access === "limited") {
    return "devices.pairing.limitedAccess";
  }
  return access === "node"
    ? "devices.pairing.nodeAccessSummary"
    : "devices.pairing.fullAccessSummary";
}
