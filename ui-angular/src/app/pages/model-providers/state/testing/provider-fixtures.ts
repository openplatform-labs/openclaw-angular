// Test support only.
import type { ModelAuthStatusResult, ProviderLoginOption } from "@ui/api/types.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";

type Capability = NonNullable<ModelAuthStatusResult["providerCapabilities"]>[number];

export function capability(provider: string, overrides: Partial<Capability> = {}): Capability {
  return { provider, apiKeySupported: false, quickApiKeySetup: false, ...overrides };
}

export function loginOption(
  id: string,
  brandId: string,
  label: string,
  kind: ProviderLoginOption["kind"],
  overrides: Partial<ProviderLoginOption> = {},
): ProviderLoginOption {
  return { id, brandId, label, kind, featured: false, ...overrides };
}

export function providerCard(overrides: Partial<ModelProviderCard> = {}): ModelProviderCard {
  return {
    id: "openai",
    displayName: "OpenAI",
    profiles: [],
    profileProviderIds: {},
    profileOrders: {},
    profileOrderStoredProviders: [],
    profileOrderExplicitProviders: [],
    profileOrderLocks: {},
    credentialProviderIds: ["openai"],
    logoutTargets: [],
    configKeys: [],
    configApiKeys: [],
    modelCount: 1,
    availableModelCount: 1,
    unknownModelCount: 0,
    ...overrides,
  };
}
