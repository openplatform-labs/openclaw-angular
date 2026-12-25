import { computed, linkedSignal } from "@angular/core";
import { splitTrailingAuthProfile } from "@openclaw-src/agents/model-ref-profile.ts";
import type { ModelsProbeResult } from "@ui/api/types.ts";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { canonicalModelAuthProviderId } from "@ui/lib/model-auth.ts";
import { modelSettingFallbacks, modelSettingPrimary } from "@ui/lib/model-setting.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  modelCatalogRef,
  type DefaultModelSelection,
  type ModelPickerEntry,
  type ModelProviderCard,
  type ModelProviderPendingLogout,
  type ModelProviderRemovalTarget,
} from "@ui/pages/model-providers/data.ts";
import { createKeyReplacement, type ModelProvidersProps } from "./key-replacement";
import { apiKeySource, profileIdentity } from "./profile-presentation";
import {
  hasProviderUsageDetails,
  hasSeparateAccountLimits,
  isProviderUsable,
  needsAuthAttention,
  probeStatus,
  providerStatus,
} from "./status-presentation";

registerEnglishCatalog(registerSettingsEnglish);

export type ProviderRowProps = Pick<
  ModelProvidersProps,
  | "accountUsage"
  | "authStatus"
  | "busy"
  | "canMutate"
  | "canViewProfiles"
  | "configBusy"
  | "configuredModels"
  | "keyDraft"
  | "keyEditorProvider"
  | "loginBusy"
  | "messages"
  | "mutationBlockedReason"
  | "onCloseKeyEditor"
  | "onConnect"
  | "onOpenKeyEditor"
  | "onProbe"
  | "onRequestLogout"
  | "onSaveKey"
  | "probeAvailable"
  | "probeResults"
  | "providerQuery"
> & { defaultModels: DefaultModelSelection };

export function providerName(card: ModelProviderCard): string {
  return (
    card.providerName ||
    (card.displayName && card.displayName !== card.id
      ? card.displayName
      : providerDisplayLabel(card.id))
  );
}

export function modelsText(card: ModelProviderCard): string | null {
  const { modelCount, availableModelCount, unknownModelCount } = card;
  const count = String(modelCount);
  const available = String(availableModelCount);
  if (modelCount === 0) {
    return null;
  }
  if (unknownModelCount === modelCount) {
    return modelCount === 1
      ? t("modelProviders.modelAvailabilityUnknown")
      : t("modelProviders.modelsAvailabilityUnknown", { count });
  }
  if (unknownModelCount > 0) {
    return t("modelProviders.modelsAvailabilityPartial", {
      count,
      available,
      unknown: String(unknownModelCount),
    });
  }
  if (availableModelCount < modelCount) {
    return modelCount === 1
      ? t("modelProviders.modelsAvailableOne", { available })
      : t("modelProviders.modelsAvailable", { available, count });
  }
  return modelCount === 1 ? t("modelProviders.modelOne") : t("modelProviders.models", { count });
}

/** Where a key that belongs to no account comes from. */
export function keySource(card: ModelProviderCard): string | undefined {
  if (card.apiKey?.source === "config") {
    return t("modelProviders.credentials.keyFromConfig");
  }
  if (card.apiKey?.source !== "env") {
    return undefined;
  }
  return card.apiKey.envVar
    ? t("modelProviders.credentials.keyFromEnvNamed", { name: card.apiKey.envVar })
    : t("modelProviders.credentials.keyFromEnv");
}

/** The only key has a row of its own, so the button that replaces it belongs there. */
export function hasKeyRow(card: ModelProviderCard, showProfiles: boolean): boolean {
  const savedKeys = card.profiles.filter((profile) => profile.type === "api_key").length;
  const hasSource = keySource(card) !== undefined;
  return hasSource ? savedKeys === 0 : savedKeys === 1 && showProfiles;
}

/** What is saved, for someone who may not see the accounts. */
export function hiddenCredentialSummary(card: ModelProviderCard): string | undefined {
  const count = (type: ModelProviderCard["profiles"][number]["type"]) =>
    card.profiles.filter((profile) => profile.type === type).length;
  const source = apiKeySource(card);
  const parts = [
    ["modelProviders.credentials.oauth", count("oauth")] as const,
    ["modelProviders.credentials.tokenProfiles", count("token")] as const,
    ["modelProviders.credentials.profileKey", source ? 0 : count("api_key")] as const,
  ].flatMap(([key, amount]) => (amount > 0 ? [t(key, { count: String(amount) })] : []));
  if (parts.length > 0) {
    return parts.join(" · ");
  }
  return source
    ? undefined
    : t(
        isProviderUsable(card)
          ? "modelProviders.row.managedOutside"
          : "modelProviders.credentials.none",
      );
}

/** The credential in one line, for a closed row. */
export function credentialLine(card: ModelProviderCard): string | undefined {
  const [only, ...others] = card.profiles;
  if (only) {
    return others.length === 0
      ? profileIdentity(only, card.profiles)
      : t("modelProviders.profiles.accounts", { count: String(card.profiles.length) });
  }
  return (
    apiKeySource(card) ??
    (isProviderUsable(card) ? t("modelProviders.row.managedOutside") : undefined)
  );
}

export function needsCredentialFix(card: ModelProviderCard): boolean {
  return (
    card.catalogStatus === "auth-rejected" ||
    (needsAuthAttention(card) && card.auth?.kind !== "expiring")
  );
}

/** Names of the default models that stop working without this provider. */
export function defaultModelsUsing(
  card: ModelProviderCard,
  { primary, fallbacks, utilityModel }: DefaultModelSelection,
  configuredModels: readonly ModelPickerEntry[],
): string | undefined {
  const names = [
    primary,
    ...fallbacks,
    modelSettingPrimary(utilityModel),
    ...modelSettingFallbacks(utilityModel),
  ].flatMap((ref) => {
    const model = ref ? splitTrailingAuthProfile(ref).model : "";
    const entry = configuredModels.find((candidate) => modelCatalogRef(candidate) === model);
    const provider = entry?.provider ?? (model.includes("/") ? model.split("/", 1)[0] : "");
    return provider && canonicalModelAuthProviderId(provider) === card.id
      ? [entry?.name ?? model]
      : [];
  });
  return names.length > 0 ? [...new Set(names)].join(", ") : undefined;
}

/** What can be removed here, and what stays because it is managed somewhere else. */
export function removalPlan(card: ModelProviderCard): {
  removeTargets: ModelProviderRemovalTarget[];
  keptSource?: string;
  configKey?: string;
} {
  const providers = new Set(card.logoutTargets.map((target) => target.provider));
  for (const profile of card.profiles) {
    if (profile.type === "api_key" && profile.logoutSupported) {
      providers.add(card.profileProviderIds[profile.profileId] ?? card.id);
    }
  }
  const references = card.configApiKeys.filter((key) => key.reference);
  const kept = [
    card.apiKey?.source === "env" ? apiKeySource(card) : undefined,
    references.length > 0
      ? t("modelProviders.remove.secretReferences", {
          keys: references.map(({ key }) => key).join(", "),
        })
      : undefined,
    card.profiles.some((profile) => profile.externallyManaged || profile.source === "external")
      ? t("modelProviders.row.managedOutside")
      : undefined,
  ]
    .filter(Boolean)
    .join("; ");
  const configKey = card.configApiKeys.find((key) => !key.reference)?.key;
  return {
    ...(configKey ? { configKey } : {}),
    removeTargets: [
      ...[...providers].map((provider) => ({ provider })),
      ...(configKey ? [{ provider: configKey, credentialType: "api_key" as const }] : []),
    ],
    ...(kept ? { keptSource: kept } : {}),
  };
}

export function probeReport(result: ModelsProbeResult | undefined) {
  return result
    ? {
        summary: probeStatus(result),
        targets: result.results.map((target) => ({
          label: target.label,
          text: [
            t(`modelProviders.probe.status.${target.status}`),
            ...(target.latencyMs === undefined
              ? []
              : [t("modelProviders.probe.latency", { ms: String(target.latencyMs) })]),
          ].join(" · "),
          error: target.error ? formatUiExternalText(target.error) : null,
        })),
      }
    : null;
}

/** The line under a provider that is not connected. */
export function unconnectedSummary(card: ModelProviderCard) {
  const status = providerStatus(card);
  if (status || card.modelCount === 0) {
    return { status };
  }
  const models =
    card.modelCount === 1
      ? t("modelProviders.modelOne")
      : t("modelProviders.models", { count: String(card.modelCount) });
  return { status, text: t("modelProviders.row.catalogOnly", { models }) };
}

/** One provider with its key form and actions. Call it in the injection context of the row. */
export function createProviderRow(options: {
  card: () => ModelProviderCard;
  props: () => ProviderRowProps;
  /** Whether a sign-in exists for the provider, from the page state. */
  canConnect: (card: ModelProviderCard) => boolean;
  /** The address asked for the account order of this provider. */
  revealOrder?: () => boolean;
}) {
  const { card, props } = options;
  const named = (action: string, name = providerName(card())) =>
    t("modelProviders.actionNamed", { action, name });
  const mutationDisabled = computed(() => !props().canMutate || props().configBusy);
  const blockedReason = () => props().mutationBlockedReason ?? "";
  const usable = computed(() => isProviderUsable(card()));

  const message = computed(
    () => props().messages[`key:${card().id}`] ?? props().messages[card().id],
  );
  const probeResult = computed(() => props().probeResults[card().id]);
  const editingKey = computed(() => props().keyEditorProvider === card().id);
  /** The gateway tried the new key and the provider refused it. */
  const keyRejected = computed(
    () => editingKey() && message()?.kind === "error" && probeResult()?.status === "auth",
  );

  const reveal = computed(() => options.revealOrder?.() ?? false);
  const expanded = linkedSignal<boolean, boolean | undefined>({
    source: reveal,
    computation: (revealed, previous) => revealed || previous?.value,
  });
  const open = computed(
    () =>
      expanded() ??
      (editingKey() ||
        Boolean(message()) ||
        Boolean(probeResult()) ||
        Boolean(props().busy[`probe:${card().id}`]) ||
        needsCredentialFix(card()) ||
        props().providerQuery === card().id),
  );

  const organizationUsage = computed(() => {
    const { usage } = card();
    return Boolean(usage?.costHistory || usage?.billing?.some((entry) => entry.type === "spend"));
  });
  const accountLimits = computed(() => hasSeparateAccountLimits(card()) && !organizationUsage());
  const limitsPerAccount = computed(() => {
    const { id, profiles, profileProviderIds, usage } = card();
    const { accountUsage, canViewProfiles } = props();
    return (
      canViewProfiles &&
      Boolean(accountUsage) &&
      usage !== undefined &&
      canonicalModelAuthProviderId(usage.provider) === "openai" &&
      id === "openai" &&
      !organizationUsage() &&
      profiles.some(
        ({ profileId, type }) =>
          type !== "api_key" &&
          (profileProviderIds[profileId] ?? id) === "openai" &&
          (usage.authProfileId === profileId || (!usage.authProfileId && !usage.error)),
      )
    );
  });
  const summaryCard = computed(() =>
    open() && limitsPerAccount() ? { ...card(), usage: undefined } : card(),
  );

  const showProfiles = computed(() => props().canViewProfiles && card().profiles.length > 0);
  const authModeBlocked = computed(() => {
    const mode = card().configAuthMode;
    return mode && mode !== "api-key" ? mode : null;
  });
  const savingKey = computed(() => Boolean(props().busy[`key:${card().id}`]));
  const keyAction = computed(() => {
    if (card().apiKeySupported === false || editingKey()) {
      return null;
    }
    const mode = authModeBlocked();
    const inRow = hasKeyRow(card(), showProfiles());
    return {
      /** Beside the only key, instead of among the other actions. */
      inRow,
      label: t(inRow ? "modelProviders.apiKey.replace" : "modelProviders.apiKey.set"),
      name: named(t(inRow ? "modelProviders.apiKey.replaceNamed" : "modelProviders.apiKey.set")),
      disabled: savingKey() || mutationDisabled() || mode !== null,
      title: mode ? t("modelProviders.apiKey.authModeBlocked", { mode }) : blockedReason(),
    };
  });
  const keyProvider = () => card().configKey ?? card().id;
  const replacement = createKeyReplacement({
    props,
    provider: () => (editingKey() ? keyProvider() : ""),
  });
  const keyLocked = computed(
    () =>
      savingKey() ||
      mutationDisabled() ||
      card().apiKeySupported === false ||
      authModeBlocked() !== null,
  );
  const canSaveKey = computed(
    () =>
      editingKey() && !keyLocked() && !replacement.needsChoice() && props().keyDraft.trim() !== "",
  );

  const removals = computed(() => {
    const { id, configKeys } = card();
    const models = defaultModelsUsing(card(), props().defaultModels, props().configuredModels);
    const target = { cardId: id, label: providerName(card()) };
    const state = {
      disabled: mutationDisabled() || Boolean(props().busy[`logout:${id}`]),
      title: blockedReason(),
    };
    const action = t("modelProviders.remove.action");
    const entries: ({
      /** The config key to remove, or null for all access that can be removed here. */
      configKey: string | null;
      label: string;
      name: string;
      pending: ModelProviderPendingLogout;
    } & typeof state)[] = configKeys.map((configKey) => {
      const several = configKeys.length > 1;
      const name = named(action, several ? configKey : target.label);
      return {
        ...state,
        configKey,
        label: several ? name : action,
        name,
        pending: { ...target, removeConfigKey: configKey, defaultModels: models },
      };
    });
    const plan = removalPlan(card());
    if (plan.removeTargets.length > 0) {
      const label = t("modelProviders.remove.accessAction");
      entries.push({
        ...state,
        configKey: null,
        label,
        name: named(label),
        pending: { ...target, ...plan, ...(models ? { defaultModels: models } : {}) },
      });
    }
    return entries;
  });
  const probeAction = computed(() => {
    if (!usable()) {
      return null;
    }
    const testing = Boolean(props().busy[`probe:${card().id}`]);
    const label = t(testing ? "modelProviders.probe.testing" : "modelProviders.probe.test");
    const available = props().probeAvailable;
    return {
      label,
      name: named(label),
      disabled: testing || !props().canMutate || !available,
      title: available ? blockedReason() : t("modelProviders.probe.unavailable"),
    };
  });
  const connectAction = computed(() => {
    if (!options.canConnect(card())) {
      return null;
    }
    const connected = usable() || card().profiles.length > 0;
    const add = "modelProviders.profiles.addAccount";
    return {
      label: t(connected ? add : "modelProviders.row.connect"),
      name: named(t(connected ? add : "modelProviders.login.action")),
      disabled: mutationDisabled() || props().loginBusy,
    };
  });

  return {
    name: computed(() => providerName(card())),
    open,
    toggle: () => expanded.set(!open()),
    credential: computed(() => (open() ? undefined : credentialLine(card()))),
    plan: computed(() => (accountLimits() ? undefined : summaryCard().usage?.plan)),
    models: computed(() => modelsText(card())),
    /** Null while the open key form explains the rejection itself. */
    status: computed(() =>
      open() && keyRejected() ? null : providerStatus(summaryCard(), probeResult()),
    ),
    showProfiles,
    hiddenCredentials: computed(() =>
      showProfiles() ? undefined : hiddenCredentialSummary(card()),
    ),
    keySource: computed(() => keySource(card())),
    voice: computed(() =>
      card().voiceApiKeyRequired
        ? {
            title: t("modelProviders.voice.title"),
            detail: t(
              card().id === "openai"
                ? "modelProviders.voice.detail"
                : "modelProviders.voice.providerDetail",
              { provider: providerName(card()) },
            ),
            status: t("modelProviders.voice.status"),
          }
        : null,
    ),
    /** Limits of the provider, unless its accounts show their own. */
    limits: computed(() => {
      const { usage } = card();
      if (!usage || limitsPerAccount()) {
        return null;
      }
      const detailed = hasProviderUsageDetails(usage);
      if (!detailed && !(accountLimits() && usage.plan)) {
        return null;
      }
      return {
        usage,
        detailed,
        account: accountLimits()
          ? [t("modelProviders.limits.oneAccount"), usage.plan].filter(Boolean).join(" · ")
          : null,
      };
    }),
    message,
    keyRejected,
    probe: computed(() => (keyRejected() ? null : probeReport(probeResult()))),

    keyAction,
    openKeyEditor(): void {
      if (keyAction()?.disabled === false) {
        props().onOpenKeyEditor(card().id);
      }
    },
    keyEditor: {
      open: editingKey,
      busy: savingKey,
      disabled: keyLocked,
      replacement,
      /** The new key takes the place of a saved one. */
      replaces: computed(
        () =>
          card().apiKey?.source === "config" ||
          card().profiles.some((profile) => profile.type === "api_key"),
      ),
      canSave: canSaveKey,
      saveLabel: computed(() =>
        t(
          props().busy[`check:key:${card().id}`]
            ? "modelProviders.apiKey.checking"
            : savingKey()
              ? "modelProviders.saving"
              : "common.save",
        ),
      ),
      save(): void {
        if (canSaveKey()) {
          props().onSaveKey(card().id, keyProvider(), replacement.profileId());
        }
      },
      close(): void {
        if (!savingKey()) {
          props().onCloseKeyEditor();
        }
      },
    },
    removals,
    /** Asks to confirm. Nothing is removed yet. */
    remove(configKey: string | null): void {
      const entry = removals().find((candidate) => candidate.configKey === configKey);
      if (entry && !entry.disabled) {
        props().onRequestLogout(entry.pending);
      }
    },
    probeAction,
    runProbe(): void {
      if (probeAction()?.disabled === false) {
        const { id, credentialProviderIds } = card();
        props().onProbe(
          id,
          providerName(card()),
          credentialProviderIds.length > 0 ? credentialProviderIds : [id],
        );
      }
    },
    connectAction,
    connect(): void {
      if (connectAction()?.disabled === false) {
        props().onConnect(card());
      }
    },
  };
}

export type ProviderRow = ReturnType<typeof createProviderRow>;
