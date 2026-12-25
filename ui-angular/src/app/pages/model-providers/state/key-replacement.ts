import { computed, effect, linkedSignal } from "@angular/core";
import { normalizeProviderId } from "@openclaw/model-catalog-core/provider-id";
import { resolveDefaultTokenProfileId } from "@openclaw-src/agents/auth-profiles/identity.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ModelProvidersOwner } from "./model-providers-controller";
import { profileIdentity } from "./profile-presentation";

registerEnglishCatalog(registerSettingsEnglish);

export type ModelProvidersProps = ReturnType<ModelProvidersOwner["viewProps"]>["props"];

/** The key saved in the config, which belongs to every agent. */
const CONFIG_KEY = "config";

/** Which saved API key a new one replaces. Call it in an injection context. */
export function createKeyReplacement(options: {
  props: () => Pick<ModelProvidersProps, "authStatus" | "canViewProfiles">;
  /** Empty while the form is closed, which also forgets the choice. */
  provider: () => string;
  /** Replaces the key of exactly this account. */
  profileId?: () => string | undefined;
}) {
  const target = () => options.profileId?.();
  const keys = computed(() => {
    const provider = normalizeProviderId(options.provider());
    const { authStatus, canViewProfiles } = options.props();
    if (!provider || !canViewProfiles) {
      return [];
    }
    const owner = authStatus?.providers.find(
      (entry) => normalizeProviderId(entry.provider) === provider,
    );
    const profiles = owner?.profiles.filter((profile) => profile.type === "api_key") ?? [];
    const defaultId = resolveDefaultTokenProfileId(provider);
    const saved = profiles.map((profile) => ({
      value:
        profile.configuredForProvider && profile.profileId === defaultId
          ? CONFIG_KEY
          : profile.profileId,
      label: profileIdentity(profile, profiles),
      profileId: profile.profileId as string | undefined,
      configured: profile.configuredForProvider,
      shared: profile.configuredForProvider || profile.shared === true,
      named: Boolean(profile.displayName || profile.email || profiles.length > 1),
    }));
    if (owner?.apiKey?.source !== "config") {
      return saved;
    }
    const shared = saved.find((key) => key.profileId === defaultId);
    return [
      ...saved,
      {
        value: CONFIG_KEY,
        label: shared
          ? t("modelProviders.apiKey.configAndAccount", { account: shared.label })
          : t("modelProviders.credentials.configKey"),
        profileId: undefined,
        configured: true,
        shared: true,
        named: false,
      },
    ];
  });
  const choice = linkedSignal<{ open: boolean; only?: string }, string | undefined>({
    source: () => {
      const saved = keys();
      return {
        open: options.provider() !== "",
        ...(saved.length === 1 && saved[0] ? { only: saved[0].value } : {}),
      };
    },
    computation: ({ open, only }, previous) => (open ? (previous?.value ?? only) : undefined),
  });
  // Closing must forget the choice even when the closed form reads nothing.
  effect(() => void choice());
  const selected = computed(() => {
    const profileId = target();
    return keys().find((key) => (profileId ? key.profileId === profileId : key.value === choice()));
  });
  const needsChoice = computed(
    () => !selected() && (target() !== undefined || keys().length > 1 || choice() !== undefined),
  );
  return {
    /** The account to send with the key. Undefined for the key of the config. */
    profileId: computed(() => {
      const key = selected();
      return key?.configured ? undefined : key?.profileId;
    }),
    /** Nothing can be saved until the person says which key is meant. */
    needsChoice,
    /** Whether the key serves every agent. Undefined when the gateway does not say. */
    shared: computed(() => {
      const key = selected();
      if (key) {
        return key.shared;
      }
      const providers = options.props().authStatus?.sharedApiKeyProviders;
      return providers === "all" || providers?.includes(normalizeProviderId(options.provider()));
    }),
    label: computed(() => {
      const key = selected();
      if (!key) {
        return undefined;
      }
      return key.named || target()
        ? t("modelProviders.apiKey.replaceFor", { account: key.label })
        : t("modelProviders.apiKey.replaceNamed");
    }),
    /** The keys to choose from, or null when there is nothing to choose. */
    options: computed(() =>
      !target() && (keys().length > 1 || needsChoice())
        ? [
            { value: "", label: t("modelProviders.login.chooseAccount"), disabled: true },
            ...keys().map(({ value, label }) => ({ value, label, disabled: false })),
          ]
        : null,
    ),
    value: computed(() => selected()?.value ?? ""),
    choose: (value: string) => choice.set(value),
  };
}

export type KeyReplacement = ReturnType<typeof createKeyReplacement>;

/** The dialog that saves a key for a provider. Call it in an injection context. */
export function createKeyDialog(
  props: () => Pick<
    ModelProvidersProps,
    | "addProviderId"
    | "addProviderKey"
    | "addProviderOpen"
    | "addProviderProfileId"
    | "addStartChat"
    | "authStatus"
    | "busy"
    | "canMutate"
    | "canViewProfiles"
    | "configBusy"
    | "credentialAgentLabel"
    | "modelRequired"
    | "onAddProvider"
    | "onAddProviderToggle"
  >,
) {
  const replacement = createKeyReplacement({
    props,
    provider: () => {
      const { addProviderId, addProviderOpen, addStartChat } = props();
      return addProviderOpen && !addStartChat ? addProviderId : "";
    },
    profileId: () => props().addProviderProfileId,
  });
  const busy = computed(() => Boolean(props().busy["add"]));
  const disabled = computed(() => !props().canMutate || props().configBusy || busy());
  const canSave = computed(
    () =>
      !disabled() &&
      !props().addStartChat &&
      !replacement.needsChoice() &&
      props().addProviderId !== "" &&
      props().addProviderKey.trim() !== "",
  );
  return {
    replacement,
    busy,
    disabled,
    canSave,
    title: computed(() =>
      t(
        props().addProviderProfileId
          ? "modelProviders.apiKey.replaceNamed"
          : "modelProviders.add.title",
      ),
    ),
    description: computed(() => {
      const { addStartChat, credentialAgentLabel: agent } = props();
      const label = replacement.label();
      const shared = replacement.shared();
      if (addStartChat || replacement.needsChoice() || shared === undefined) {
        return label ?? t("modelProviders.credentials.label", { agent });
      }
      const scope = shared
        ? t("modelProviders.apiKey.shared")
        : t("modelProviders.apiKey.agentOnly", { agent });
      return label ? `${label} · ${scope}` : scope;
    }),
    saveLabel: computed(() =>
      t(
        props().busy["check:add"]
          ? "modelProviders.apiKey.checking"
          : busy()
            ? "modelProviders.saving"
            : replacement.label()
              ? "modelProviders.apiKey.replaceNamed"
              : "modelProviders.add.save",
      ),
    ),
    save(): void {
      if (canSave()) {
        props().onAddProvider(props().modelRequired, replacement.profileId());
      }
    },
    close(): void {
      if (!busy()) {
        props().onAddProviderToggle();
      }
    },
  };
}
