import type {
  SystemAgentSetupActivateParams,
  SystemAgentSetupDetectResult,
} from "@ui/api/types.ts";

export type ManualProvider = SystemAgentSetupDetectResult["manualProviders"][number];

export function manualProviderActivation(
  providers: readonly ManualProvider[],
  providerId: string,
  apiKey: string,
): SystemAgentSetupActivateParams | null {
  const provider = providers.find((candidate) => candidate.id === providerId);
  const value = apiKey.trim();
  return provider && value
    ? {
        kind: "api-key",
        authChoice: provider.id,
        apiKey: value,
        ...(provider.modelTarget ? { modelTarget: provider.modelTarget } : {}),
      }
    : null;
}

export function manualProviderName(provider: ManualProvider): string {
  return provider.groupLabel?.trim() || provider.label;
}

/** How the provider is reached, when its name does not say so already. */
export function manualProviderMethod(provider: ManualProvider): string | undefined {
  const method = provider.label.trim();
  return method === manualProviderName(provider) ? undefined : method;
}
