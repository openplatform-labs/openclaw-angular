import { computed, DestroyRef, untracked, type Signal } from "@angular/core";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import type { InlineCommandDisclosurePolicy } from "@ui/pages/chat/chat-inline-command-presentation.ts";
import type { SystemEventRenderItem } from "@ui/pages/chat/chat-system-event-grouping.ts";
import type { BuildChatItemsProps } from "@ui/pages/chat/chat-thread-build.ts";
import {
  buildCachedChatItems,
  chatInputTargetRunId,
  findLiveStreamIndex,
  getChatItemsGeneration,
  getExpandedToolCards,
  getExpandedUserMessages,
  getExpansionStateVersion,
  getExplicitToolExpansion,
  resetChatThreadState,
  setExpansionState,
  subscribeExpansionState,
  syncToolCardExpansionState,
  toggleExpansionState,
} from "@ui/pages/chat/chat-thread.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { I18nService } from "../../../core/i18n/i18n.service";
import { createParkedProjection } from "../platform/parked-projection";
import { createDocumentVisibility } from "./document-visibility";

export type RenderChatItem = ReturnType<typeof buildCachedChatItems>[number];
export type LiveStreamItem = Extract<RenderChatItem, { kind: "stream" }>;

/** The model supplies the pane id and the locale. */
export type ChatThreadInput = Omit<BuildChatItemsProps, "paneId" | "locale">;

export type ChatThreadSnapshot = {
  readonly items: readonly RenderChatItem[];
  readonly generation: number;
};

export type ChatThreadDisclosures = {
  autoExpandToolCalls: boolean;
  bubbleMode?: boolean;
  inlineCommands?: InlineCommandDisclosurePolicy;
  /** The rows built from the snapshot, whose activity groups and lifecycle cards also open. */
  transcriptItems?: readonly SystemEventRenderItem[];
};

export type ChatThreadModelOptions = AdapterOptions & {
  /** Identifies one mounted pane. Its cached items are dropped when the model is destroyed. */
  paneId: string;
  input: () => ChatThreadInput;
  presented?: () => boolean;
  disclosures?: (snapshot: ChatThreadSnapshot) => ChatThreadDisclosures;
};

export interface ChatThreadModel {
  /** Publishes when `generation` changes, not for text added to the live reply: read `live`. */
  readonly snapshot: Signal<ChatThreadSnapshot>;
  readonly items: Signal<readonly RenderChatItem[]>;
  readonly generation: Signal<number>;
  /** The reply being streamed. It has the same key as its row in `items`. */
  readonly live: Signal<LiveStreamItem | undefined>;
  /** Everything loaded, also while a search narrows `items`. */
  readonly unfiltered: Signal<ChatThreadSnapshot>;
  readonly searchFiltering: Signal<boolean>;
  resolveLive(item: LiveStreamItem): LiveStreamItem;
  inputTargetRunId(key: string): string | null | undefined;
  isToolCardExpanded(key: string, card?: ToolCard): boolean;
  /** The reader's own choice; undefined while the default applies. */
  explicitExpansion(key: string): boolean | undefined;
  isActivityExpanded(key: string): boolean;
  isUserMessageExpanded(messageId: string): boolean;
  /** `expanded` is the state now on screen, when it can differ from the stored default. */
  toggleToolCard(key: string, expanded?: boolean): void;
  toggleActivity(key: string, expanded?: boolean): void;
  setExpanded(key: string, expanded: boolean): void;
  toggleUserMessage(messageId: string): void;
}

const sameSnapshot = (previous: ChatThreadSnapshot, next: ChatThreadSnapshot) =>
  previous.items === next.items && previous.generation === next.generation;

/** Angular owner of ui/src/pages/chat/chat-thread.ts for one pane. */
export function createChatThreadModel(options: ChatThreadModelOptions): ChatThreadModel {
  const injector = adapterInjector(createChatThreadModel, options);
  const { paneId } = options;
  const i18n = injector.get(I18nService);
  const documentVisible = createDocumentVisibility({ injector });
  const presented = () => documentVisible() && (options.presented?.() ?? true);
  const sessionKey = computed(() => options.input().sessionKey);

  // The builder edits the live row of a cached array in place, so every frame must publish.
  const frame = createParkedProjection(
    () => {
      const input: BuildChatItemsProps = { ...options.input(), paneId, locale: i18n.locale() };
      const filtering = input.searchOpen === true && Boolean(input.searchQuery?.query.trim());
      const items = buildCachedChatItems(input);
      const unfiltered = filtering
        ? buildCachedChatItems(
            {
              ...input,
              searchOpen: false,
              searchQuery: undefined,
              messageRecovery: undefined,
            },
            "unfiltered",
          )
        : items;
      return {
        sessionKey: input.sessionKey,
        filtering,
        showToolCalls: input.showToolCalls,
        visible: { items, generation: getChatItemsGeneration(items) },
        unfiltered: { items: unfiltered, generation: getChatItemsGeneration(unfiltered) },
      };
    },
    presented,
    () => sessionKey(),
  );

  const snapshot = computed(() => frame().visible, { equal: sameSnapshot });
  const unfiltered = computed(() => frame().unfiltered, { equal: sameSnapshot });
  const live = computed(() => {
    const { items } = frame().visible;
    const item = items[findLiveStreamIndex(items)];
    return item?.kind === "stream" ? item : undefined;
  });
  const searchFiltering = computed(() => frame().filtering);
  const shownSession = computed(() => frame().sessionKey);
  const showToolCalls = computed(() => frame().showToolCalls);

  const syncedToolCards = computed(
    () => {
      const current = snapshot();
      const disclosures = options.disclosures?.(current);
      syncToolCardExpansionState(
        shownSession(),
        current.items,
        disclosures?.autoExpandToolCalls ?? false,
        searchFiltering() || !showToolCalls(),
        disclosures?.inlineCommands,
        disclosures?.transcriptItems,
        disclosures?.bubbleMode,
      );
      const values = getExpandedToolCards(shownSession());
      return {
        values,
        version: getExpansionStateVersion(values),
        inlineCommands: disclosures?.inlineCommands,
      };
    },
    {
      equal: (previous, next) =>
        previous.values === next.values &&
        previous.version === next.version &&
        previous.inlineCommands === next.inlineCommands,
    },
  );
  const userMessages = computed(() => {
    // Looked up again per snapshot: the per-session cache evicts old sessions.
    snapshot();
    return getExpandedUserMessages(shownSession());
  });
  const follow = <T extends ReadonlyMap<string, unknown>>(source: () => T) =>
    ownerSignal(
      source,
      { read: (values) => values, subscribe: subscribeExpansionState },
      { injector },
    );
  const toolCardValues = follow(() => syncedToolCards().values);
  const userMessageValues = follow(userMessages);

  const isActivityExpanded = (key: string) => {
    syncedToolCards();
    return toolCardValues().get(key) ?? false;
  };
  const toggle = (key: string, expanded?: boolean) =>
    untracked(() => toggleExpansionState(syncedToolCards().values, key, expanded));

  injector.get(DestroyRef).onDestroy(() => resetChatThreadState(paneId));

  return {
    snapshot,
    items: computed(() => snapshot().items),
    generation: computed(() => snapshot().generation),
    live,
    unfiltered,
    searchFiltering,
    resolveLive(item) {
      const current = live();
      return current?.key === item.key ? current : item;
    },
    inputTargetRunId: (key) => chatInputTargetRunId(snapshot().items, key),
    isToolCardExpanded(key, card) {
      const { inlineCommands } = syncedToolCards();
      return (
        inlineCommands?.readInlineToolExpansion(toolCardValues(), key, card) ??
        isActivityExpanded(key)
      );
    },
    explicitExpansion(key) {
      syncedToolCards();
      return getExplicitToolExpansion(toolCardValues(), key);
    },
    isActivityExpanded,
    isUserMessageExpanded: (messageId) => userMessageValues().get(messageId) ?? false,
    toggleToolCard: toggle,
    toggleActivity: toggle,
    setExpanded: (key, expanded) =>
      untracked(() => setExpansionState(syncedToolCards().values, key, expanded)),
    toggleUserMessage: (messageId) =>
      untracked(() => toggleExpansionState(userMessages(), messageId)),
  };
}
