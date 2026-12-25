import {
  afterNextRender,
  computed,
  DOCUMENT,
  effect,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { registerMenuShortcuts } from "@ui/components/menu-shortcuts.ts";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerModelFavoritesEnglish } from "@ui/i18n/locales/en-model-favorites.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { isModelCatalogLoading } from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import {
  hasModelPickerOptions,
  isModelPickerOptionSelected,
  modelProviderId,
  type ChatModelPickerOption,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";
import {
  loadProviderModelOrder,
  saveModelPickerFavoritesTab,
  saveProviderModelOrder,
} from "@ui/pages/chat/components/model-provider-order.ts";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  resolveCatalogStatus,
  resolveModelAuthState,
  type CatalogStatus,
  type ModelAuthState,
} from "./catalog-status";
import {
  createFavoritesOpening,
  createModelFavorites,
  type FavoriteContext,
  type ModelFavorites,
} from "./favorites";
import {
  FAVORITES_GROUP,
  modelRowKey,
  modelRuntimeId,
  prepareModelGroups,
  providerRuntimeOptions,
} from "./model-groups";
import {
  asClick,
  resolveAccountSection,
  type AccountRow,
  type AccountSection,
  type AccountSectionProps,
  type ModelRow,
  type PickerList,
  type PickerSection,
} from "./model-picker-rows";
import { resolveModelPickerTrigger, type ModelPickerTrigger } from "./model-picker-trigger";
import type { ModelPickerOptions } from "./model-picker-types";
import { formatModelCooldown, modelSearchRows, resolveModelRow } from "./model-row";
import {
  createModelSearch,
  modelProviderTab,
  type ModelSearch,
  type ModelSearchCatalog,
} from "./model-search";
import { createPickerWindow, type PickerRowPlace, type PickerWindow } from "./picker-window";
import {
  prepareProviderAuth,
  providerCooldown,
  resolveProviderHeadingAuth,
} from "./provider-heading";
import { createProviderRail, type ProviderRail } from "./provider-rail";
import { createRowReorder } from "./row-reorder";
import { resolveRuntimeChoices, type RuntimeChoice } from "./runtime-choice";
import { createTargetGroupStates } from "./target-groups";

registerEnglishCatalog(registerModelControlsEnglish);
registerEnglishCatalog(registerModelFavoritesEnglish);

export interface ModelPickerElements {
  /** The button that opens the picker. */
  readonly trigger: () => HTMLElement | undefined;
  /** The surface of the picker. */
  readonly surface: () => HTMLElement | undefined;
  /** The scroll container of the rows, while it is on screen. */
  readonly viewport: () => HTMLDivElement | undefined;
}

export interface ModelPickerSearchView {
  readonly query: Signal<string>;
  /** Nothing can be searched while the session keeps its model. */
  readonly shown: Signal<boolean>;
  readonly filtering: Signal<boolean>;
  /** The search found nothing. */
  readonly empty: Signal<boolean>;
  /** For `aria-activedescendant` and `aria-controls`. */
  readonly activeDescendant: Signal<string | undefined>;
  readonly controls: Signal<string | undefined>;
  setQuery(query: string): void;
  /** Enter chooses, the arrows move the highlight. */
  keydown(event: KeyboardEvent): void;
  /** Connects the field until the returned function is called. It takes the focus on opening. */
  register(input: HTMLInputElement): () => void;
}

export interface ModelPicker {
  readonly trigger: Signal<ModelPickerTrigger>;
  /** Does what the button does when there is nothing to pick. */
  openSetup(): void;
  readonly open: Signal<boolean>;
  setOpen(open: boolean): void;
  /** Stays true after the first opening. The list is not needed before. */
  readonly mounted: Signal<boolean>;
  readonly search: ModelPickerSearchView;
  readonly favorites: Pick<ModelFavorites, "saving" | "retryable"> & { retry(event: Event): void };
  /** The model of a session that keeps it. The list is not shown then. */
  readonly lockedLabel: Signal<string | undefined>;
  readonly showBrowser: Signal<boolean>;
  /** Only a line of text or the locked model. */
  readonly compact: Signal<boolean>;
  /** Null for one provider, and while the search shows all of them together. */
  readonly rail: Signal<ProviderRail | null>;
  readonly singleProvider: Signal<boolean>;
  readonly sections: Signal<readonly PickerSection[]>;
  /** The height of all rows, for the element that holds them. */
  readonly height: PickerWindow["height"];
  measureRow: PickerWindow["measureRow"];
  /** Connects a row, so that it can take the focus. */
  registerRow(key: string, element: HTMLElement): () => void;
  readonly auth: Signal<ModelAuthState | null>;
  readonly setup: Signal<((provider?: string) => void) | undefined>;
  readonly status: Signal<CatalogStatus | null>;
  /** Where the models of the shown provider run. Null while there is no choice. */
  readonly runtimes: Signal<readonly RuntimeChoice[] | null>;
  selectRuntime(choice: RuntimeChoice): void;
  /** The accounts of a session that keeps its model. */
  readonly lockedAccounts: Signal<AccountSection | undefined>;
  /** Why models are missing from the list. */
  readonly policyNote: Signal<string | undefined>;
  /** Digits choose a row and the slash goes to the search. For the whole picker. */
  keydown(event: KeyboardEvent): void;
  /** Escape empties the search before it closes the picker. True when it did. */
  clearSearchOnEscape(event: KeyboardEvent): boolean;
}

const SEARCH_KEYS = ["Enter", "ArrowDown", "ArrowUp"];
let pickers = 0;

/**
 * The model picker of a chat: its button, the providers with their models, favorites, other
 * agents and accounts, the search over all of them, and the choice itself.
 *
 * Port of ui/src/pages/chat/components/chat-model-picker.tsx and chat-model-picker-panel.tsx.
 * Create it in an injection context.
 */
export function createModelPicker(
  options: Signal<ModelPickerOptions>,
  elements: ModelPickerElements,
  context: FavoriteContext = inject(APPLICATION_CONTEXT),
): ModelPicker {
  const injector = inject(Injector);
  const document = inject(DOCUMENT);
  const prefix = `chat-model-picker-${++pickers}`;
  const optionId = (key: string) => `${prefix}-option-${encodeURIComponent(key)}`;
  const listId = (key: string) => `${prefix}-list-${encodeURIComponent(key)}`;

  const requestedOpen = computed(() => options().open === true);
  const open = linkedSignal(requestedOpen);
  const mounted = signal(false);
  const now = createVisibleTime(30_000, { active: open });

  const modelOptions = computed(() => options().modelOptions);
  const disabled = computed(() => options().disabled);
  const locked = computed(() => options().modelSelectionLocked);
  const selectedModelValue = computed(() => options().selectedModelValue);
  const selectedAgentRuntime = computed(() => options().selectedAgentRuntime);
  const sessionModelPinned = computed(() => options().sessionModelPinned);
  const targetGroups = computed(() => options().targetGroups);
  const targetStates = createTargetGroupStates(targetGroups);
  const rowScope = computed(
    () => ({
      disabled: disabled(),
      selectedModelValue: selectedModelValue(),
      selectedAgentRuntime: selectedAgentRuntime(),
      sessionModelPinned: sessionModelPinned(),
    }),
    {
      equal: (left, right) =>
        left.disabled === right.disabled &&
        left.selectedModelValue === right.selectedModelValue &&
        left.selectedAgentRuntime === right.selectedAgentRuntime &&
        left.sessionModelPinned === right.sessionModelPinned,
    },
  );

  const presentationOf = (provider: string) =>
    modelOptions().find((option) => option.provider === provider && option.presentation)
      ?.presentation;
  const headingOf = (provider: string) =>
    provider === FAVORITES_GROUP
      ? undefined
      : providerDisplayLabel(provider, presentationOf(provider));

  const favorites = createModelFavorites(
    context,
    computed(() => options().sessionKey),
    mounted,
  );
  const opening = createFavoritesOpening(favorites, open, selectedModelValue);

  // ---- Providers and where they run

  const modelOrder = signal<ReadonlyMap<string, string[]>>(loadProviderModelOrder());
  const runtimeOverrides = signal<ReadonlyMap<string, string | null>>(new Map());
  const providerOptions = computed(() => Map.groupBy(modelOptions(), modelProviderId));
  const providerRuntime = (provider: string): string | null => {
    const choices = providerOptions().get(provider) ?? [];
    const selected = choices.find((option) =>
      selectedModelValue() ? option.value === selectedModelValue() : option.isDefault,
    );
    if (selected) {
      return selectedAgentRuntime() ?? modelRuntimeId(selected);
    }
    const chosen = runtimeOverrides().get(provider);
    return chosen !== undefined ? chosen : choices[0] ? modelRuntimeId(choices[0]) : null;
  };
  const runtimeModelOptions = computed(() =>
    [...providerOptions()].flatMap(([provider, choices]) =>
      providerRuntimeOptions(choices, providerRuntime(provider)),
    ),
  );
  const groups = computed(() =>
    prepareModelGroups(
      {
        modelOptions: runtimeModelOptions(),
        targetGroups: targetGroups(),
        selectedModelValue: selectedModelValue(),
        selectedAgentRuntime: selectedAgentRuntime(),
      },
      { keys: favorites.keys(), savedKeys: favorites.savedKeys(), opening: opening() },
      modelOrder(),
    ),
  );
  const providerAuth = computed(() =>
    prepareProviderAuth(options().modelAuthStatusResult, options().authProfileId),
  );
  const accounts = computed(() => options().accountSection?.viewProps(0));
  const showBrowser = computed(
    () =>
      groups().hasOptions ||
      Boolean(options().accountSection && !isModelCatalogLoading(options().modelCatalogState)),
  );

  // ---- Search

  // On its own: a large list is not prepared again because an account changed.
  const modelRows = computed(() => {
    const filtering = search.filtering();
    return modelSearchRows(locked() ? [] : groups().providerGroups, rowScope(), {
      heading: headingOf,
      filtering,
      favorites: filtering ? opening().keys : [],
      modelOptions: filtering ? runtimeModelOptions() : [],
      defaultLabel: t("chat.modelControls.default"),
    });
  });
  const catalog = computed((): ModelSearchCatalog => {
    const current = groups();
    const providerGroups = locked() ? [] : current.providerGroups;
    const targets = locked() ? [] : current.targetGroups;
    const account = accounts();
    return {
      activeProvider: current.openingProvider,
      providers: [
        ...providerGroups.map(([provider]) => provider),
        ...targets.map((group) => `target:${group.id}`),
      ],
      rows: [
        ...modelRows(),
        ...targets.flatMap((group) =>
          group.options.map((entry) => ({
            key: `target:${group.id}:${entry.value}`,
            list: `target:${group.id}`,
            provider: `target:${group.id}`,
            name: entry.label.toLocaleLowerCase(),
            providerLabel: group.label.toLocaleLowerCase(),
            reference: entry.value,
            selected: false,
            hasShortcut: true,
            disabled: disabled(),
          })),
        ),
        ...(account?.options.map((entry) => ({
          key: `account:${entry.value}`,
          list: "accounts",
          name: entry.label.toLocaleLowerCase(),
          keywords: entry.description?.toLocaleLowerCase(),
          providerLabel: "account",
          reference: `account:${entry.value}`,
          selected: entry.value === account.currentValue,
          hasShortcut: false,
          disabled: account.disabled || Boolean(entry.disabled),
          visible: account.open,
        })) ?? []),
      ],
    };
  });
  const search: ModelSearch = createModelSearch(catalog);

  const tabs = computed(() =>
    catalog().providers.filter((id) => {
      const tab = modelProviderTab(id);
      return tab === id || !providerOptions().has(tab);
    }),
  );
  const activeTab = computed(() => tabs().find((id) => search.providerOpen(id)));
  const rail = createProviderRail(
    computed(() => ({
      favorites: groups().providerGroups.some(([provider]) => provider === FAVORITES_GROUP),
      providers: tabs().filter((id) => providerOptions().has(id)),
      targets: groups().targetGroups,
      active: activeTab(),
      disabled: disabled(),
    })),
    presentationOf,
    (provider) => {
      saveModelPickerFavoritesTab(provider === FAVORITES_GROUP);
      search.selectProvider(provider);
    },
  );

  // ---- Rows on screen

  /** The rows of each group with their keys, which are not cheap to make for a long catalog. */
  const groupRows = computed(() =>
    groups().providerGroups.map(([provider, { lead, more }]) => {
      const withKey = (entry: ChatModelPickerOption) => ({
        entry,
        key: modelRowKey(entry, provider),
      });
      return { provider, lead: lead.map(withKey), more: more.map(withKey) };
    }),
  );
  const layout = computed((): string[] => {
    const { targetGroups: targets } = groups();
    if (search.filtering()) {
      return [
        ...search.matches().map((row) => row.key),
        ...targets
          .filter((group) => !group.options.length)
          .map((group) => `state:target:${group.id}`),
        ...(accounts()?.error ? ["error:accounts"] : []),
      ];
    }
    return [
      ...groupRows().flatMap(({ provider, lead, more }) =>
        search.providerOpen(provider)
          ? [
              `heading:${provider}`,
              ...lead.map((row) => row.key),
              ...(search.moreOpen(provider)
                ? more.map((row) => row.key)
                : more.length
                  ? [`more:${provider}`]
                  : []),
            ]
          : [],
      ),
      ...targets.flatMap((group) =>
        search.providerOpen(`target:${group.id}`)
          ? [
              `heading:target:${group.id}`,
              ...(group.options.length
                ? group.options.map((entry) => `target:${group.id}:${entry.value}`)
                : [`state:target:${group.id}`]),
            ]
          : [],
      ),
    ];
  });
  const rowWindow = createPickerWindow({
    rows: layout,
    highlighted: search.highlighted,
    shortcuts: () =>
      search
        .selectable()
        .slice(0, 9)
        .map((row) => row.key),
    viewport: elements.viewport,
  });

  // ---- Focus

  const rowElements = new Map<string, HTMLElement>();
  let input: HTMLInputElement | undefined;
  /** The row that takes the focus as soon as it is in the document. */
  let focusRow: string | undefined;
  /** What had the focus when the picker opened. The search only takes it from there. */
  let focusedOnOpen: Element | null | undefined;
  const focusSearch = () => input?.focus({ preventScroll: true });
  const focusSearchOnOpen = () => {
    if (focusedOnOpen === undefined) {
      return;
    }
    if (!untracked(open) || document.activeElement !== focusedOnOpen) {
      focusedOnOpen = undefined;
    } else if (input?.isConnected) {
      focusedOnOpen = undefined;
      focusSearch();
    }
  };

  // ---- Opening and closing

  let wasOpen = false;
  const settleOpen = (next: boolean) => {
    if (next === wasOpen) {
      return;
    }
    wasOpen = next;
    const { onOpenChange, onOpen, accountSection } = options();
    if (next) {
      mounted.set(true);
    }
    onOpenChange?.(next);
    if (next) {
      void onOpen?.();
      focusedOnOpen = document.activeElement;
      queueMicrotask(focusSearchOnOpen);
      return;
    }
    accountSection?.onClose();
    focusRow = undefined;
    focusedOnOpen = undefined;
    search.resetProvider();
    search.setQuery("");
  };
  const setOpen = (next: boolean) =>
    untracked(() => {
      if (next && disabled()) {
        return;
      }
      open.set(next);
      settleOpen(next);
    });
  effect(() => {
    const next = open();
    untracked(() => settleOpen(next));
  });

  /** A keyboard choice returns the focus to the button. A pointer has moved on already. */
  const closeAfterSelection = (event: Event) => {
    setOpen(false);
    if (!(event instanceof MouseEvent) || event.detail === 0) {
      elements.trigger()?.focus({ preventScroll: true });
    }
  };

  // ---- Choosing

  const selectModel = (entry: ChatModelPickerOption, event: Event) =>
    untracked(() => {
      event.stopPropagation();
      const resetsPin = entry.isDefault && sessionModelPinned();
      if (disabled() || locked() || (entry.disabled && !resetsPin)) {
        event.preventDefault();
        return;
      }
      if (
        entry.resetsHiddenModel ||
        !isModelPickerOptionSelected(entry, selectedModelValue(), selectedAgentRuntime())
      ) {
        void options().onModelSelect(
          entry.commitValue,
          options().sessionKey,
          entry.runtimeOverride ??
            (entry.isDefault || entry.agentRuntime !== undefined ? null : undefined),
        );
      }
      closeAfterSelection(event);
    });
  const selectTarget = (groupId: string, value: string, event: Event) =>
    untracked(() => {
      event.stopPropagation();
      if (disabled() || locked()) {
        event.preventDefault();
        return;
      }
      options().onTargetSelect?.(groupId, value);
      closeAfterSelection(event);
    });
  const activate = (key: string, event: Event) => {
    const row = search.selectable().find((candidate) => candidate.key === key);
    if (!row) {
      return;
    }
    if (row.list === "accounts") {
      accounts()?.onSelect(key.slice("account:".length), asClick(event));
      return;
    }
    const target = groups().targetGroups.find((group) => row.provider === `target:${group.id}`);
    if (target) {
      selectTarget(target.id, row.reference, event);
      return;
    }
    const model = groupRows()
      .flatMap(({ lead, more }) => [...lead, ...more])
      .find((candidate) => candidate.key === key);
    if (model) {
      selectModel(model.entry, event);
    }
  };

  // ---- Order of the rows

  const reorders = new Map<string, ReturnType<typeof createRowReorder>>();
  const reorderableRows = (provider: string) => {
    const group = groupRows().find((candidate) => candidate.provider === provider);
    return (
      search.moreOpen(provider)
        ? [...(group?.lead ?? []), ...(group?.more ?? [])]
        : (group?.lead ?? [])
    )
      .filter(({ entry }) => provider === FAVORITES_GROUP || !entry.isDefault)
      .map(({ entry }) => entry.value);
  };
  const moveModel = (
    provider: string,
    source: string,
    destination: string,
    side: "before" | "after",
    keyboard: boolean,
  ) =>
    untracked(() => {
      if (keyboard) {
        keepRowFocus(provider, source);
      }
      if (provider === FAVORITES_GROUP) {
        favorites.move(source, destination, side);
        return;
      }
      const group = groupRows().find((candidate) => candidate.provider === provider);
      if (!group) {
        return;
      }
      const all = [...group.lead, ...group.more].filter(({ entry }) => !entry.isDefault);
      const next = all.map(({ entry }) => entry.value).filter((value) => value !== source);
      next.splice(next.indexOf(destination) + Number(side === "after"), 0, source);
      const order = new Map(modelOrder());
      const visible = new Set(next);
      order.set(provider, [
        ...next,
        ...(order.get(provider) ?? []).filter((value) => !visible.has(value)),
      ]);
      modelOrder.set(order);
      saveProviderModelOrder(order);
    });
  /** A row that changes its place is taken out of the document for a moment, and loses the focus. */
  const keepRowFocus = (provider: string, value: string) => {
    const group = groupRows().find((candidate) => candidate.provider === provider);
    focusRow = [...(group?.lead ?? []), ...(group?.more ?? [])].find(
      ({ entry }) => entry.value === value,
    )?.key;
    afterNextRender(focusPendingRow, { injector });
  };
  const reorderOf = (provider: string) => {
    const existing = reorders.get(provider);
    if (existing) {
      return existing;
    }
    const isFavorites = provider === FAVORITES_GROUP;
    const providerScope = {};
    const reorder = createRowReorder({
      scope: () => (isFavorites ? favorites.scope() : providerScope),
      rows: () => reorderableRows(provider),
      disabled: () => disabled() || search.filtering() || (isFavorites && favorites.disabled()),
      move: (source, destination, side, keyboard) =>
        moveModel(provider, source, destination, side, keyboard),
    });
    reorders.set(provider, reorder);
    return reorder;
  };

  // ---- View models

  const rowBase = (key: string, place: PickerRowPlace | undefined, extraShortcut?: string) => {
    const state = search.row(key);
    return {
      key,
      id: optionId(key),
      place,
      highlighted: search.highlighted() === key,
      rank: state?.rank,
      position: state?.position,
      size: state?.size,
      keyShortcuts:
        [state?.shortcut?.toString(), extraShortcut].filter(Boolean).join(" ") || undefined,
    };
  };
  const modelRow = (
    { entry, key }: { readonly entry: ChatModelPickerOption; readonly key: string },
    provider: string,
    place: PickerRowPlace,
    hideCooldown: boolean,
    movable: boolean,
  ): ModelRow => {
    const presentation = resolveModelRow(entry, rowScope(), {
      heading: headingOf(provider),
      contextWindow: options().contextWindow,
      hideCooldown,
    });
    const reorder =
      movable && (provider === FAVORITES_GROUP || !entry.isDefault)
        ? reorderOf(provider)(entry.value)
        : undefined;
    const starred = favorites.keys().includes(entry.value);
    const base = rowBase(
      key,
      place,
      reorder && !reorder.disabled ? "Alt+ArrowUp Alt+ArrowDown" : undefined,
    );
    const select = (event: Event) => {
      if (!presentation.inert) {
        selectModel(entry, event);
      }
    };
    return {
      ...base,
      ...presentation,
      kind: "model",
      highlighted: base.highlighted && !presentation.blocked,
      entry,
      cooldown:
        presentation.cooldownUntil === undefined
          ? undefined
          : formatModelCooldown(presentation.cooldownUntil, now()),
      favorite: favorites.scope()
        ? {
            selected: starred,
            disabled: disabled() || favorites.disabled(),
            label: t(starred ? "chat.modelFavorites.remove" : "chat.modelFavorites.add", {
              model: [presentation.label, presentation.runtimeLabel].filter(Boolean).join(" · "),
            }),
            toggle: (event) => {
              event.stopPropagation();
              // The row can leave the list with the change.
              if (event.currentTarget === document.activeElement) {
                focusSearch();
              }
              favorites.toggle(entry.value);
            },
          }
        : undefined,
      reorder,
      select,
      keydown: (event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        if (
          reorder &&
          !reorder.disabled &&
          event.altKey &&
          (event.key === "ArrowUp" || event.key === "ArrowDown")
        ) {
          event.preventDefault();
          event.stopPropagation();
          reorder.onMove(event.key === "ArrowUp" ? -1 : 1);
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select(event);
        }
      },
    };
  };
  const accountRows = (props: AccountSectionProps, windowed: boolean): AccountRow[] => {
    const places = rowWindow.places();
    return props.options.flatMap((option): AccountRow[] => {
      const key = `account:${option.value}`;
      const place = windowed ? places.get(key) : undefined;
      if (windowed && !place) {
        return [];
      }
      return [
        {
          ...rowBase(key, place),
          kind: "account",
          value: option.value,
          label: option.label,
          description: option.description,
          selected: option.value === props.currentValue,
          disabled: props.disabled || Boolean(option.disabled),
          manage: option.value === "manage",
          select: (event) => props.onSelect(option.value, asClick(event)),
        },
      ];
    });
  };
  const accountSection = (windowed: boolean): AccountSection | undefined => {
    const props = accounts();
    return props && resolveAccountSection(props, accountRows(props, windowed));
  };

  const providerSections = computed((): PickerSection[] => {
    const places = rowWindow.places();
    const filtering = search.filtering();
    return groupRows().flatMap(({ provider, lead, more }): PickerSection[] => {
      const heading = places.get(`heading:${provider}`);
      const onScreen = (rows: typeof lead) =>
        rows.flatMap((row) => {
          const place = places.get(row.key);
          return place ? [{ row, place }] : [];
        });
      const shownLead = onScreen(lead);
      const shownMore = onScreen(more);
      const more_ = places.get(`more:${provider}`);
      if (!heading && !more_ && !shownLead.length && !shownMore.length) {
        return [];
      }
      const isFavorites = provider === FAVORITES_GROUP;
      const entries = [...lead, ...more].map(({ entry }) => entry);
      const name = headingOf(provider) ?? t("chat.modelFavorites.label");
      const label = t("chat.modelControls.providerModels", { provider: name });
      const cooldown = filtering || isFavorites ? undefined : providerCooldown(entries);
      const movable = !filtering && reorderableRows(provider).length > 1;
      const list = (id: string, isMore: boolean, rows: typeof shownLead): PickerList => ({
        id: listId(id),
        label,
        more: isMore,
        rows: rows.map(({ row, place }) =>
          modelRow(row, provider, place, cooldown !== undefined, movable),
        ),
      });
      const configure = isFavorites ? undefined : options().onProviderSettings;
      const isActive = provider === groups().activeProvider;
      return [
        {
          id: provider,
          kind: isFavorites ? "favorites" : "provider",
          label,
          heading: heading && {
            place: heading,
            label: name,
            auth:
              isFavorites || (isActive && accounts())
                ? undefined
                : resolveProviderHeadingAuth(
                    provider,
                    providerRuntime(provider),
                    entries,
                    providerAuth(),
                  ),
            cooldown:
              cooldown?.until === undefined
                ? undefined
                : formatModelCooldown(cooldown.until, now()),
            accounts: isActive ? accountSection(false) : undefined,
            configure:
              configure &&
              ((event) => {
                event.stopPropagation();
                configure(provider);
              }),
          },
          lists: [
            list(provider, false, shownLead),
            ...(more.length ? [list(`${provider}:more`, true, shownMore)] : []),
          ],
          moreToggle: more_ && {
            place: more_,
            label: t("chat.modelControls.allModels", { count: String(more.length) }),
            controls: listId(`${provider}:more`),
            disabled: disabled(),
            expand: (event) => expandMore(provider, event),
          },
          state: undefined,
          error: undefined,
        },
      ];
    });
  });
  const accountsSection = computed((): PickerSection[] => {
    const section = search.filtering() ? accountSection(true) : undefined;
    const error = rowWindow.places().get("error:accounts");
    return section && (section.rows.length || error)
      ? [
          {
            id: "accounts",
            kind: "accounts",
            label: t("chat.modelAccounts.section"),
            heading: undefined,
            lists: [
              {
                id: listId("accounts"),
                label: t("chat.modelAccounts.section"),
                more: false,
                rows: section.rows,
              },
            ],
            moreToggle: undefined,
            state: undefined,
            error: error && { place: error, accounts: section },
          },
        ]
      : [];
  });
  const targetSections = computed((): PickerSection[] => {
    const places = rowWindow.places();
    const stateOf = targetStates();
    return groups().targetGroups.flatMap((group): PickerSection[] => {
      const heading = places.get(`heading:target:${group.id}`);
      const statePlace = places.get(`state:target:${group.id}`);
      const groupState = stateOf(group);
      const rows =
        groupState === "ready"
          ? group.options.flatMap((entry) => {
              const key = `target:${group.id}:${entry.value}`;
              const place = places.get(key);
              return place ? [{ entry, key, place }] : [];
            })
          : [];
      if (!heading && !statePlace && !rows.length) {
        return [];
      }
      const retry = options().onTargetRetry;
      return [
        {
          id: `target:${group.id}`,
          kind: "target",
          label: group.label,
          heading: heading && {
            place: heading,
            label: group.label,
            auth: undefined,
            cooldown: undefined,
            accounts: undefined,
            configure: undefined,
          },
          lists: [
            {
              id: listId(`target:${group.id}`),
              label: group.label,
              more: false,
              rows: rows.map(({ entry, key, place }) => ({
                ...rowBase(key, place),
                kind: "target" as const,
                value: entry.value,
                label: entry.label,
                disabled: disabled(),
                select: (event: Event) => selectTarget(group.id, entry.value, event),
              })),
            },
          ],
          moreToggle: undefined,
          state:
            statePlace && groupState !== "ready"
              ? {
                  place: statePlace,
                  status: resolveCatalogStatus({
                    state: { hasSnapshot: false, status: groupState },
                    hasOptions: false,
                    hasSelectableOptions: false,
                    errorLabel: group.errorLabel,
                    retry: retry && {
                      disabled: disabled(),
                      run: () => void retry(group.id),
                    },
                  }),
                }
              : undefined,
          error: undefined,
        },
      ];
    });
  });
  const sections = computed(() =>
    locked() || !showBrowser()
      ? []
      : [...providerSections(), ...accountsSection(), ...targetSections()],
  );

  function expandMore(provider: string, event: Event) {
    event.stopPropagation();
    const hadFocus = event.currentTarget === document.activeElement;
    search.expandMore(provider);
    if (!hadFocus) {
      return;
    }
    afterNextRender(
      () => {
        const next = untracked(search.selectable).find(
          (row) => row.provider === provider && row.more,
        );
        if (!next) {
          focusSearch();
          return;
        }
        focusRow = next.key;
        rowWindow.reveal(next.key);
        focusPendingRow();
      },
      { injector },
    );
  }
  function focusPendingRow() {
    const element = focusRow === undefined ? undefined : rowElements.get(focusRow);
    if (element) {
      focusRow = undefined;
      if (untracked(open)) {
        element.focus({ preventScroll: true });
      }
    }
  }

  // ---- What happens by itself

  effect((onCleanup) => {
    const failure = open() ? favorites.error() : undefined;
    if (!failure) {
      return;
    }
    const notice = new AbortController();
    onCleanup(() => notice.abort());
    untracked(() =>
      showToast({
        message: t(`chat.modelFavorites.${failure.kind}`),
        severity: failure.kind === "savedNotRefreshed" ? "warning" : "error",
        signal: notice.signal,
      }),
    );
  });
  const prefetchAccounts = computed(() => {
    const provider = groups().activeProvider;
    return open() &&
      (locked() || (provider !== undefined && search.providerOpen(provider) && !search.filtering()))
      ? options().accountSection?.prefetch
      : undefined;
  });
  effect(() => {
    const prefetch = prefetchAccounts();
    untracked(() => prefetch?.());
  });
  effect((onCleanup) => {
    // The button is in it too: a digit or a slash typed there belongs to the picker, not to the text.
    const picker = elements.surface()?.closest("details");
    if (!picker) {
      return;
    }
    onCleanup(
      registerMenuShortcuts(picker, () => {
        const rows = untracked(search.selectable)
          .slice(0, 9)
          .flatMap((row, index) => {
            const element = rowElements.get(row.key);
            return row.hasShortcut && element ? [{ element, key: String(index + 1) }] : [];
          });
        return input ? [...rows, { element: input, key: "/" }] : rows;
      }),
    );
  });

  // ---- The rest of the panel

  const auth = computed(() =>
    resolveModelAuthState(groups().providerGroups, {
      providerOpen: search.providerOpen,
      filtering: search.filtering(),
    }),
  );
  const settingsProvider = computed(() => {
    const { activeProvider } = groups();
    return activeProvider !== undefined && search.providerOpen(activeProvider)
      ? activeProvider
      : activeTab();
  });
  const policyRestricted = computed(
    () => options().modelCatalogState?.modelSelectionPolicy?.restricted === true,
  );
  const hasOptions = computed(() => hasModelPickerOptions(options()));

  return {
    trigger: computed(() => resolveModelPickerTrigger(options())),
    openSetup: () => untracked(() => options().onModelSetup?.()),
    open: open.asReadonly(),
    setOpen,
    mounted: mounted.asReadonly(),
    search: {
      query: search.query,
      shown: computed(
        () =>
          !locked() &&
          (hasOptions() ||
            options().accountSection !== undefined ||
            isModelCatalogLoading(options().modelCatalogState)),
      ),
      filtering: search.filtering,
      empty: computed(() => search.filtering() && search.matches().length === 0),
      activeDescendant: computed(() => {
        const key = search.highlighted();
        return key === undefined ? undefined : optionId(key);
      }),
      controls: computed(() =>
        open()
          ? sections()
              .flatMap(({ lists }) => lists.map(({ id }) => id))
              .join(" ") || undefined
          : undefined,
      ),
      setQuery(next) {
        search.setQuery(next);
        afterNextRender(
          () => {
            const key = untracked(search.highlighted);
            if (key !== undefined) {
              rowWindow.reveal(key);
            }
          },
          { injector },
        );
      },
      keydown: (event) =>
        untracked(() => {
          if (event.isComposing || event.keyCode === 229 || !SEARCH_KEYS.includes(event.key)) {
            return;
          }
          if (!search.selectable().length) {
            return;
          }
          event.preventDefault();
          if (event.key === "Enter") {
            const key = search.highlighted();
            if (key !== undefined) {
              activate(key, event);
            }
            return;
          }
          const next = search.step(event.key === "ArrowDown" ? 1 : -1);
          if (next !== undefined) {
            rowWindow.reveal(next);
          }
        }),
      register(element) {
        input = element;
        queueMicrotask(focusSearchOnOpen);
        return () => {
          if (input === element) {
            input = undefined;
          }
        };
      },
    },
    favorites: {
      saving: favorites.saving,
      retryable: favorites.retryable,
      retry(event) {
        event.stopPropagation();
        focusSearch();
        favorites.retry();
      },
    },
    lockedLabel: computed(() => (locked() ? options().triggerModelLabel : undefined)),
    showBrowser: computed(() => !locked() && showBrowser()),
    compact: computed(() => {
      const state = options().modelCatalogState;
      return (
        locked() ||
        (!hasOptions() &&
          state?.status === "ready" &&
          !isModelCatalogLoading(state) &&
          policyRestricted())
      );
    }),
    rail: computed(() =>
      !locked() && showBrowser() && tabs().length !== 1 && !search.filtering() ? rail : null,
    ),
    singleProvider: computed(() => tabs().length === 1),
    sections,
    height: rowWindow.height,
    measureRow: rowWindow.measureRow,
    registerRow(key, element) {
      rowElements.set(key, element);
      if (focusRow === key) {
        focusPendingRow();
      }
      return () => {
        if (rowElements.get(key) === element) {
          rowElements.delete(key);
        }
      };
    },
    auth: computed(() => (locked() || !showBrowser() ? null : auth())),
    setup: computed(() => options().onModelSetup),
    status: computed(() => {
      const { modelCatalogState: state, onModelSetup } = options();
      return locked() || (auth() && state?.status === "ready")
        ? null
        : resolveCatalogStatus({
            state,
            hasOptions: modelOptions().length > 0,
            hasSelectableOptions: groups().hasSelectableOptions,
            onSetup: onModelSetup && (() => onModelSetup()),
          });
    }),
    runtimes: computed(() => {
      const provider = settingsProvider();
      return provider === undefined ||
        locked() ||
        !showBrowser() ||
        search.filtering() ||
        search.providerOpen(FAVORITES_GROUP)
        ? null
        : resolveRuntimeChoices(
            providerOptions().get(provider) ?? [],
            selectedModelValue(),
            providerRuntime(provider),
          );
    }),
    selectRuntime: ({ runtime, selected, blocked, option }) =>
      untracked(() => {
        const provider = settingsProvider();
        if (provider === undefined || disabled() || selected || blocked) {
          return;
        }
        if (option?.disabled) {
          options().onModelSetup?.(provider);
          return;
        }
        const current =
          selectedModelValue() || modelOptions().find((entry) => entry.isDefault)?.value;
        if (option && option.value === current) {
          void options().onModelSelect(
            option.commitValue,
            options().sessionKey,
            option.runtimeOverride ?? null,
          );
        } else {
          runtimeOverrides.update((overrides) => new Map(overrides).set(provider, runtime));
        }
      }),
    lockedAccounts: computed(() => (locked() ? accountSection(false) : undefined)),
    policyNote: computed(() =>
      policyRestricted() && (locked() || groups().hasOptions)
        ? t("chat.modelControls.restrictedModelsHelp")
        : undefined,
    ),
    keydown: (event) =>
      untracked(() => {
        const root = event.currentTarget;
        if (
          event.defaultPrevented ||
          !open() ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.target instanceof HTMLInputElement ||
          event
            .composedPath()
            .some(
              (node) =>
                node instanceof HTMLElement &&
                node !== root &&
                node.matches('[role="menu"][popover], details[data-chat-native-picker]'),
            )
        ) {
          return;
        }
        const row = /^[1-9]$/u.test(event.key)
          ? search.selectable()[Number(event.key) - 1]
          : undefined;
        if (event.key === "/" && input) {
          event.preventDefault();
          event.stopPropagation();
          focusSearch();
        } else if (row?.hasShortcut) {
          event.preventDefault();
          event.stopPropagation();
          activate(row.key, event);
        }
      }),
    clearSearchOnEscape: (event) =>
      untracked(() => {
        if (event.key !== "Escape" || !search.query() || !input) {
          return false;
        }
        if (!event.composedPath().includes(input)) {
          return false;
        }
        search.setQuery("");
        event.preventDefault();
        event.stopPropagation();
        return true;
      }),
  };
}
