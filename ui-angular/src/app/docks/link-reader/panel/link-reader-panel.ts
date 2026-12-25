import {
  afterEveryRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  type Signal,
  signal,
  untracked,
} from "@angular/core";
import {
  createLinkReaderPanel,
  LINK_READER_TAB_LIMIT,
  type LinkReaderPanelOwner,
} from "@ui/components/link-reader-panel-owner.ts";
import {
  tabLabel,
  type ReaderReadyView,
  type ReaderSection,
  type ReaderTab,
} from "@ui/components/link-reader-panel-view.ts";
import { LINK_READER_METADATA_REQUEST_EVENT } from "@ui/components/link-reader-response.ts";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import type { PanelHostedTabsElement } from "@ui/components/panel-hosted-tabs.ts";
import { LINK_READER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { type DockView, readDock } from "../../../shared/panel/dock";
import { createAfterRender } from "../../terminal/after-render";
import {
  connectPanelInputs,
  type LinkReaderPanelInputs,
  type LinkReaderPanelMembers,
  type ScrollPortRef,
} from "./panel-inputs";

/** `openclaw-link-reader-panel` with the members that the frame and the chat pane use. */
export type LinkReaderPanelElement = PanelHostedTabsElement &
  LinkReaderPanelMembers & {
    handleToggleRequest(event: Event): void;
    /** False when the panel left the document before it was drawn. */
    readonly updateComplete: Promise<boolean>;
  };

/** What one tab shows. A new object after each change, since the tab of ui/src changes in place. */
export type ReaderTabView = {
  readonly id: string;
  readonly label: string;
  readonly icon: string | undefined;
  readonly target: LinkReaderTarget | null;
  readonly content:
    | { readonly kind: "empty" | "loading" }
    | {
        readonly kind: "error";
        /** Without one the panel is not connected. */
        readonly message: string | undefined;
        readonly retrying: boolean;
      }
    | { readonly kind: "ready"; readonly view: ReaderReadyView };
  readonly loading: boolean;
};

export type LinkReaderPanelView = {
  readonly dock: DockView;
  /** The panel is on the screen, or in its place in the chat. */
  readonly shown: boolean;
  readonly embedded: boolean;
  readonly mobile: boolean;
  /** The header of the chat panel shows the tabs. */
  readonly tabsInHeader: boolean;
  readonly connected: boolean;
  readonly tabs: readonly ReaderTabView[];
  readonly active: ReaderTabView | undefined;
  readonly newTabDisabled: boolean;
  readonly urlDraft: string;
  readonly invalidUrl: boolean;
  /** The link for which there was no tab left. */
  readonly tabLimitUrl: string | null;
  /** The icon of the readers, if they have one in common. */
  readonly readerIcon: string | undefined;
};

export type LinkReaderPanel = {
  readonly view: Signal<LinkReaderPanelView>;
  readonly scrollPortRef: () => ScrollPortRef | undefined;
  readonly actions: Pick<
    LinkReaderPanelOwner,
    "selectHostedTab" | "closeTab" | "closePanel" | "commitUrl" | "editUrl"
  > & {
    newTab(): void;
    refresh(trigger?: HTMLButtonElement): void;
    loadSection(section: ReaderSection): void;
  };
};

function tabView(tab: ReaderTab, connected: boolean): ReaderTabView {
  const { id, target, view } = tab;
  const content = (): ReaderTabView["content"] => {
    if (!target) {
      return { kind: "empty" };
    }
    if (view.status === "ready") {
      return { kind: "ready", view: { ...view, sections: { ...view.sections } } };
    }
    if (view.status === "error") {
      const message = connected ? view.message : undefined;
      return { kind: "error", message, retrying: view.retrying === true };
    }
    return connected ? { kind: "loading" } : { kind: "error", message: undefined, retrying: false };
  };
  return {
    id,
    label: tabLabel(tab),
    icon: target?.reader.icon,
    target,
    content: content(),
    loading: view.status === "loading",
  };
}

/** The members that the frame, the chat pane and the side region use on the element. */
function defineMembers(element: HTMLElement, owner: LinkReaderPanelOwner): LinkReaderPanelElement {
  const updateComplete = () =>
    element.isConnected ? owner.updateComplete : Promise.resolve(false);
  const members: PropertyDescriptorMap = {
    hostedTabs: { get: () => owner.hostedTabs() },
    activeHostedTabId: { get: () => owner.state.activeId },
    updateComplete: { get: updateComplete },
    handleToggleRequest: { value: (event: Event) => owner.handleToggleRequest(event) },
    selectHostedTab: { value: (id: string) => owner.selectHostedTab(id) },
    closeHostedTab: {
      value: async (id: string) => {
        owner.closeTab(id);
        await updateComplete();
      },
    },
  };
  for (const [name, member] of Object.entries(members)) {
    Object.defineProperty(element, name, { ...member, configurable: true });
  }
  // SAFETY: with the inputs, these are all the members that LinkReaderPanelElement adds.
  return element as LinkReaderPanelElement;
}

/**
 * The link reader on the element of a component, in an injection context. The rules are those of
 * ui/src: tabs and their documents, sections that load later, reconnecting, the dock and the focus.
 * It starts working after the first render that has the element in the document.
 */
export function connectLinkReaderPanel(options: {
  element: HTMLElement;
  inputs: () => LinkReaderPanelInputs;
  /** Called once the panel works. The returned function runs when the panel is destroyed. */
  mounted: (element: LinkReaderPanelElement) => (() => void) | void;
}): LinkReaderPanel {
  const destroyRef = inject(DestroyRef);
  const { element } = options;
  const inputs = connectPanelInputs(element, options.inputs, () => owner.inputsChanged());
  const props = inputs.element;
  const revision = signal(0);
  const owner = createLinkReaderPanel(
    props,
    createAfterRender(inject(Injector)),
    (activeId) => ({
      address: element.querySelector<HTMLInputElement>(".lr-url") ?? undefined,
      content:
        [...element.querySelectorAll<HTMLElement>(".lr-content")].find(
          (content) => content.dataset["readerTab"] === activeId,
        ) ?? undefined,
    }),
    () => revision.update((value) => value + 1),
  );
  const panel = defineMembers(element, owner);

  effect(() => {
    inputs.read();
    untracked(() => owner.inputsChanged());
  });

  const stops: (() => void)[] = [];
  const connect = () => {
    if (destroyRef.destroyed || !element.isConnected) {
      return;
    }
    waiting.destroy();
    owner.connect();
    stops.push(
      listen(window, "keydown", (event) => {
        const section = element.querySelector(".link-reader-panel");
        if (
          event.key === "Escape" &&
          !event.defaultPrevented &&
          section &&
          event.composedPath().includes(section)
        ) {
          event.preventDefault();
          owner.closePanel();
        }
      }),
      listen(window, LINK_READER_PANEL_TOGGLE_EVENT, (event) => {
        if (!props.embedded) {
          owner.handleToggleRequest(event);
        }
      }),
      listen(window, LINK_READER_METADATA_REQUEST_EVENT, () => owner.publishMetadata()),
    );
    const unmount = options.mounted(panel);
    if (unmount) {
      stops.push(unmount);
    }
  };
  const waiting = afterEveryRender({ mixedReadWrite: () => untracked(connect) });
  destroyRef.onDestroy(() => {
    stops.forEach((stop) => stop());
    owner.dispose();
  });

  const view = computed((): LinkReaderPanelView => {
    revision();
    const { state } = owner;
    const { embedded, available, client, readers, suppressed } = props;
    const connected = available && client !== null;
    const tabs = state.tabs.map((tab) => tabView(tab, connected));
    const active = tabs.find((tab) => tab.id === state.activeId);
    const icons = new Set(readers.map((reader) => reader.icon));
    return {
      dock: readDock(owner.dockLayout),
      shown: active !== undefined && !suppressed && (embedded || owner.dockLayout.open),
      embedded,
      mobile: props.mobile === true,
      tabsInHeader: embedded && props.tabsInHeader,
      connected,
      tabs,
      active,
      newTabDisabled: tabs.length >= LINK_READER_TAB_LIMIT || !available || readers.length === 0,
      urlDraft: state.urlDraft,
      invalidUrl: state.invalidUrl,
      tabLimitUrl: state.tabLimitUrl,
      readerIcon: icons.size === 1 ? readers[0]?.icon : undefined,
    };
  });

  return {
    view,
    scrollPortRef: () => props.onScrollPortRef,
    actions: {
      selectHostedTab: owner.selectHostedTab,
      closeTab: owner.closeTab,
      closePanel: owner.closePanel,
      commitUrl: owner.commitUrl,
      editUrl: (value) => owner.editUrl(value),
      newTab: () => owner.createTab(),
      refresh: (trigger) => owner.refresh(trigger),
      loadSection: (section) => owner.requestSection(section),
    },
  };
}
