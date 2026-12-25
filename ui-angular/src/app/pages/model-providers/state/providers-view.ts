import { computed, linkedSignal, signal } from "@angular/core";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { canonicalModelAuthProviderId } from "@ui/lib/model-auth.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { DefaultModelSelection } from "@ui/pages/model-providers/data.ts";
import type { ModelProvidersView } from "./default-models";
import type { LoginProvider } from "./login-providers";
import {
  hasVerifiedProvider,
  isProviderUsable,
  providerSignInRejected,
} from "./status-presentation";

registerEnglishCatalog(registerSettingsEnglish);

const POPULAR_FALLBACK_SIZE = 8;
const SEARCHABLE_SIZE = 6;

const searchText = (text: string) => text.toLocaleLowerCase().normalize("NFC");

/** Which parts of the page show, and in which order. */
export function createProvidersLayout(
  view: () => Pick<
    ModelProvidersView,
    | "addProviderOpen"
    | "canMutate"
    | "cards"
    | "configBusy"
    | "configuredModels"
    | "decisionModels"
    | "error"
    | "fastModeOverridden"
    | "loading"
    | "loginBusy"
    | "modelRequired"
    | "providerDetailsReady"
    | "providerUsageFailed"
    | "providerUsageStalled"
    | "thinkingOverridden"
  > & { defaultModels: DefaultModelSelection },
  options: { firstRunUnresolved?: () => boolean } = {},
) {
  const setUp = computed(() => view().cards.some(isProviderUsable));
  const settledFirst = computed(() =>
    view().providerDetailsReady && !view().loading ? !setUp() : undefined,
  );
  /** Kept while the page reads again, so its parts do not change places. */
  const first = linkedSignal<boolean | undefined, boolean | undefined>({
    source: settledFirst,
    computation: (settled, previous) => settled ?? previous?.value,
  }).asReadonly();
  const savedDefaults = computed(() => {
    const { defaultModels: saved, thinkingOverridden, fastModeOverridden } = view();
    return (
      Boolean(
        saved.primary ||
        saved.fallbacks.length > 0 ||
        saved.utilityModel ||
        saved.decisionModel ||
        saved.subagentModel,
      ) ||
      thinkingOverridden ||
      fastModeOverridden
    );
  });
  const hasModel = computed(() =>
    view().configuredModels.some((model) => model.available !== false),
  );
  return {
    /** No provider works yet. Undefined until the first read is in. */
    first,
    /** Providers that need no sign-in. */
    connected: computed(
      () =>
        new Set(
          view()
            .cards.filter((card) => isProviderUsable(card) && !providerSignInRejected(card))
            .flatMap((card) => [card.id, ...card.credentialProviderIds])
            .map(canonicalModelAuthProviderId),
        ),
    ),
    /** The default models come last when there is nothing to choose or keep yet. */
    defaults: computed((): "above" | "below" | null => {
      const available =
        savedDefaults() || hasModel() || setUp() || view().decisionModels.length > 0;
      if (!available) {
        return null;
      }
      if (first() === false || savedDefaults()) {
        return "above";
      }
      return first() ? "below" : null;
    }),
    sections: computed((): readonly ("catalog" | "providers")[] => {
      const isFirst = first();
      return isFirst === undefined
        ? []
        : isFirst
          ? ["catalog", "providers"]
          : ["providers", "catalog"];
    }),
    signedInNoModels: computed(
      () => view().modelRequired && view().cards.some(hasVerifiedProvider) && !hasModel(),
    ),
    showProviders: computed(() => {
      const { cards, error, loading, providerUsageFailed, providerUsageStalled } = view();
      return (
        !loading &&
        (cards.length > 0 || Boolean(error) || providerUsageFailed || providerUsageStalled)
      );
    }),
    catalogDisabled: computed(() => {
      const { addProviderOpen, canMutate, configBusy, loginBusy } = view();
      return (
        !canMutate ||
        configBusy ||
        loginBusy ||
        addProviderOpen ||
        options.firstRunUnresolved?.() === true
      );
    }),
  };
}

/** The searchable list of providers this gateway knows. */
export function createProviderList(
  view: () => Pick<ModelProvidersView, "cards" | "providerQuery" | "refreshing" | "updatedAt">,
) {
  const routeQuery = computed(() => view().providerQuery ?? "");
  const search = linkedSignal(() => routeQuery());
  const needle = computed(() => searchText(search().trim()));
  const matching = computed(() =>
    view()
      .cards.filter((card) =>
        [card.id, card.displayName, ...card.credentialProviderIds].some((text) =>
          searchText(text).includes(needle()),
        ),
      )
      .toSorted((a, b) => a.displayName.localeCompare(b.displayName)),
  );
  const wantsSearch = computed(() => view().cards.length > SEARCHABLE_SIZE || search() !== "");
  return {
    search: search.asReadonly(),
    setSearch: (text: string) => search.set(text),
    /** Stays once shown, so the field does not vanish while someone types. */
    searchable: linkedSignal<boolean, boolean>({
      source: wantsSearch,
      computation: (wanted, previous) => wanted || previous?.value === true,
    }).asReadonly(),
    connected: computed(() => matching().filter(isProviderUsable)),
    unconnected: computed(() => matching().filter((card) => !isProviderUsable(card))),
    noMatches: computed(() => view().cards.length > 0 && matching().length === 0),
    updated: computed(() => {
      const { refreshing, updatedAt } = view();
      return updatedAt && !refreshing
        ? t("modelProviders.updated", {
            time: formatTimeMs(updatedAt, { hour: "numeric", minute: "2-digit" }),
          })
        : undefined;
    }),
  };
}

function waysIn(provider: LoginProvider, connected: boolean): string {
  const ways = new Set(connected ? [t("modelProviders.catalog.connected")] : []);
  for (const choice of provider.choices) {
    ways.add(
      t(
        choice.kind !== "secret"
          ? "modelProviders.catalog.browserSignIn"
          : choice.requiresSetup
            ? "modelProviders.status.apiKey"
            : "modelProviders.catalog.token",
      ),
    );
  }
  if (provider.apiKeyProviders.length > 0) {
    ways.add(t("modelProviders.status.apiKey"));
  }
  return [...ways].join(" · ");
}

/** The providers someone can connect. */
export function createProviderCatalog(
  input: () => {
    providers: readonly LoginProvider[];
    connected: ReadonlySet<string>;
    /** Only a page without providers takes its query from the address. */
    first: boolean;
    providerQuery?: string;
  },
) {
  const routeQuery = computed(() => input().providerQuery ?? "");
  const draft = linkedSignal<string, string | undefined>({
    source: routeQuery,
    computation: () => undefined,
  });
  const query = computed(() => draft() ?? (input().first ? routeQuery() : ""));
  const needle = computed(() => searchText(query().trim()));
  const showAll = signal(false);
  const popular = computed(() => {
    const { providers } = input();
    const featured = providers.filter((provider) => provider.featured);
    return featured.length > 0 ? featured : providers.slice(0, POPULAR_FALLBACK_SIZE);
  });
  return {
    query,
    setQuery: (text: string) => draft.set(text),
    entries: computed(() => {
      const { connected, providers } = input();
      const shown = needle()
        ? providers.filter((provider) =>
            [
              provider.id,
              provider.label,
              ...provider.authProviders.flatMap((id) => [id, providerDisplayLabel(id)]),
              ...provider.choices.map((choice) => choice.label),
            ].some((text) => searchText(text).includes(needle())),
          )
        : showAll()
          ? providers
          : popular();
      return shown.map((provider) => ({
        provider,
        summary: waysIn(
          provider,
          provider.authProviders.some((id) => connected.has(canonicalModelAuthProviderId(id))),
        ),
      }));
    }),
    emptyText: computed(() =>
      t(needle() ? "modelProviders.noMatches" : "modelProviders.login.noProviders"),
    ),
    showAll: showAll.asReadonly(),
    canShowAll: computed(() => needle() === "" && input().providers.length > popular().length),
    toggleShowAll: () => showAll.update((all) => !all),
  };
}
