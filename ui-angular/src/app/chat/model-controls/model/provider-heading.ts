import { resolveModelRuntimeRoute } from "@openclaw-src/shared/model-runtime-route.js";
import type { ModelAuthStatusResult } from "@ui/api/types.ts";
import { registerModelProviderAuthEnglish } from "@ui/i18n/locales/en-model-provider-auth.ts";
import { normalizeChatModelProviderId } from "@ui/lib/chat/model-ref.ts";
import {
  canonicalModelAuthProviderId,
  listEffectiveModelAuthProviders,
} from "@ui/lib/model-auth.ts";
import {
  describeModelProviderAuth,
  type ModelProviderAuthLabel,
} from "@ui/lib/model-provider-auth-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeChatModelProviderGroupId } from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import type { ChatModelPickerOption } from "@ui/pages/chat/components/chat-model-picker-options.ts";

registerEnglishCatalog(registerModelProviderAuthEnglish);

/**
 * How each provider is signed in. The Claude CLI is listed for itself, with the profile of
 * Anthropic that the session uses.
 *
 * Port of prepareChatModelProviderAuth in ui/src/pages/chat/components/chat-model-provider-heading.tsx.
 */
export function prepareProviderAuth(
  status: ModelAuthStatusResult | null | undefined,
  selectedProfileId: string | undefined,
): ReadonlyMap<string, ModelProviderAuthLabel> {
  const result = new Map<string, ModelProviderAuthLabel>();
  const headingKey = (id: string) => {
    const provider = normalizeChatModelProviderId(id);
    return provider === "claude-cli"
      ? provider
      : normalizeChatModelProviderGroupId(canonicalModelAuthProviderId(provider));
  };
  for (const provider of listEffectiveModelAuthProviders(status?.providers ?? [], headingKey)) {
    const selectedProfile =
      selectedProfileId && provider.provider === "claude-cli"
        ? status?.providers
            .filter((record) => canonicalModelAuthProviderId(record.provider) === "anthropic")
            .flatMap((record) => record.profiles)
            .find((profile) => profile.profileId === selectedProfileId)
        : undefined;
    const auth = describeModelProviderAuth(
      selectedProfile ? { ...provider, profiles: [selectedProfile] } : provider,
      { authProfileId: selectedProfileId },
    );
    if (auth) {
      result.set(headingKey(provider.provider), auth);
      if (
        provider.provider === "anthropic" &&
        provider.profiles.some((profile) => profile.profileId === selectedProfileId)
      ) {
        result.set("claude-cli", auth);
      }
    }
  }
  return result;
}

export interface ProviderHeadingAuth {
  readonly kind: ModelProviderAuthLabel["kind"];
  readonly label: string;
}

/** Says how the provider is signed in, unless one of its rows asks for a sign-in. */
export function resolveProviderHeadingAuth(
  provider: string,
  runtime: string | null,
  options: readonly ChatModelPickerOption[],
  providerAuth: ReadonlyMap<string, ModelProviderAuthLabel>,
): ProviderHeadingAuth | undefined {
  const auth = providerAuth.get(
    resolveModelRuntimeRoute(provider, runtime ?? undefined) === "claudeCli"
      ? "claude-cli"
      : provider,
  );
  const signInNeeded = options.some(
    ({ disabled, unavailableReason }) =>
      disabled && (unavailableReason === "missing-auth" || unavailableReason === "auth-failed"),
  );
  return auth && !signInNeeded
    ? {
        kind: auth.kind,
        label:
          auth.kind === "api"
            ? t("modelProviders.status.apiKey")
            : [auth.label, auth.detail].filter(Boolean).join(" · "),
      }
    : undefined;
}

/** When the first model of a provider can be used again, if all of them are cooling down. */
export function providerCooldown(
  options: readonly ChatModelPickerOption[],
): { readonly until: number | undefined } | undefined {
  if (
    !options.length ||
    !options.every((option) => option.disabled && option.unavailableReason === "cooldown")
  ) {
    return undefined;
  }
  const deadlines = options.flatMap(({ unavailableUntil: until }) =>
    until === undefined ? [] : [until],
  );
  return { until: deadlines.length ? Math.min(...deadlines) : undefined };
}
