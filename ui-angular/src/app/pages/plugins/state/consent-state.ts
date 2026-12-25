import type { CapabilityConsentErrorDetails } from "@ui/../../packages/gateway-protocol/src/capability-consent-error-details.ts";

export type PluginConsentState = {
  intent: { kind: "enable"; pluginId: string; rowKey: string };
  pluginId: string;
  fallback: { name: string; version?: string; official?: boolean };
  details?: CapabilityConsentErrorDetails;
};

/** Settles with the failure message, or null. */
export type PluginConsentInspectionRead = { result: Promise<string | null> };
