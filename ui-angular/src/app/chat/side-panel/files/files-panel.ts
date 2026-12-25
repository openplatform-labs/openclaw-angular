import {
  afterNextRender,
  computed,
  effect,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { createMcpAppUnmountGate } from "@ui/components/mcp-app-unmount.ts";
import type { PanelHostedTab } from "@ui/components/panel-hosted-tabs.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  SessionWorkspacePreview,
  SidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const TREE_WIDTH = 240;
const COLUMN_MIN_WIDTH = 176;
const BROWSE_TAB = "browse";

export type FilesPanelInput = {
  readonly sessionKey: string;
  readonly previews: readonly SessionWorkspacePreview[];
  /** Null shows the file browser. */
  readonly activeId: string | null;
  /** The tabs are in the header of the region, not in the panel. */
  readonly tabsInHeader: boolean;
  readonly presentation: "desktop" | "mobile" | undefined;
  readonly treeVisible: boolean;
  readonly folderView: boolean;
  readonly onSelect: (id: string | null) => void;
  readonly onClose: (id: string) => void | boolean | Promise<boolean>;
};

export type FilesPanelTab = PanelHostedTab & {
  readonly source:
    | { readonly kind: "browse" }
    | { readonly kind: "file"; readonly filename: string }
    | {
        readonly kind: "app";
        readonly icons: readonly { src: string; mimeType?: string; sizes?: string[] }[];
      };
  /** The file is being loaded. */
  readonly connecting: boolean;
  /** The next file takes the place of this tab. */
  readonly temporary: boolean;
};

export type FilesPanelPage = {
  readonly preview: SessionWorkspacePreview;
  /** Bind it to `data-app-tab-id`. */
  readonly appId: string | null;
  /** Hidden pages stay in the document: they hold drafts and running apps. */
  readonly hidden: boolean;
};

export type FilesPanelElements = {
  /** The box around the file browser and the pages. */
  content: () => HTMLElement | null | undefined;
  /** The file browser. It needs `tabindex="-1"`. */
  catalog: () => HTMLElement | null | undefined;
};

export type FilesPanel = {
  /** What is on screen. It stays behind the input while an app is closing. */
  readonly rendered: Signal<FilesPanelInput>;
  readonly tabs: Signal<readonly FilesPanelTab[]>;
  readonly activeTabId: Signal<string | null>;
  selectTab(id: string): void;
  closeTab(id: string): Promise<void>;
  showBrowser(): void;
  /** Shows the browser and moves the focus to it. Only the page on screen can do that. */
  browseFiles(previewId: string): void;

  /** The file browser is a column beside the file. */
  readonly reading: Signal<boolean>;
  readonly catalog: Signal<{ readonly hidden: boolean; readonly inert: boolean }>;
  readonly pages: Signal<readonly FilesPanelPage[]>;
  /** Registers the element of a page, so that an app in it can end before it is removed. */
  registerPage(id: string, element: HTMLElement): () => void;

  readonly treeWidth: Signal<number>;
  readonly columnMinWidth: number;
  /** The divider between browser and file. Null when both do not fit. */
  readonly divider: Signal<{
    readonly label: string;
    /** Ratios count from the left edge, also in right-to-left text. */
    readonly ratio: number;
    readonly minRatio: number;
    readonly maxRatio: number;
  } | null>;
  /** The present ratio, from the layout. */
  measureRatio(): number;
  resizeTree(ratio: number): void;
};

type Rendered = { input: FilesPanelInput; apps: ReadonlySet<string> };

const appIds = (input: FilesPanelInput): ReadonlySet<string> =>
  new Set(
    input.previews.filter(({ content }) => content.kind === "mcp-app").map((entry) => entry.id),
  );

/** Whether the content is read beside the file browser. */
const isReader = (content: SessionWorkspacePreview["content"] | undefined): boolean => {
  switch (content?.kind) {
    case "file":
    case "loading":
    case "unavailable":
      return true;
    case "image":
    case "attachment":
    case "markdown":
      return content.file !== undefined;
    default:
      return false;
  }
};

/** The files panel: the browser, and one page for each open file or app. */
export function createFilesPanel(
  input: () => FilesPanelInput,
  elements: FilesPanelElements,
  options?: AdapterOptions,
): FilesPanel {
  const injector = adapterInjector(createFilesPanel, options);
  const pageElements = new Map<string, HTMLElement>();

  // An app must end while its frame is in the document. Until then the old pages stay.
  const revision = signal(0);
  const gate = createMcpAppUnmountGate<Rendered>(() => revision.update((value) => value + 1));
  const held = signal<Rendered | null>(null);
  effect(
    () => {
      revision();
      const next = input();
      const apps = appIds(next);
      held.set(
        untracked(() =>
          gate.render(
            JSON.stringify([...apps]),
            () => ({ input: next, apps }),
            () =>
              [...(held()?.apps ?? [])]
                .filter((id) => !apps.has(id))
                .flatMap((id) => pageElements.get(id) ?? []),
            { afterCommit: (restart) => afterNextRender(restart, { injector }) },
          ),
        ),
      );
    },
    { injector },
  );
  const rendered = computed(() => held()?.input ?? input());

  const activePreview = computed(() => {
    const { previews, activeId } = rendered();
    return previews.find((entry) => entry.id === activeId);
  });
  const reading = computed(() => {
    const { presentation, folderView } = rendered();
    return presentation === "desktop" && !folderView && isReader(activePreview()?.content);
  });

  const treeWidth = linkedSignal({
    source: () => input().sessionKey,
    computation: () => TREE_WIDTH,
  });
  const contentWidth = signal(0);
  createResizeObserver(
    () => [elements.content()].filter((element) => element != null),
    (entries) => {
      const width = entries.at(-1)?.contentRect.width;
      if (width !== undefined) {
        contentWidth.set(width);
      }
    },
    { injector },
  );
  /** Converts between the share of the browser and a ratio from the left edge. */
  const mirrored = (ratio: number) => {
    const content = elements.content();
    return content && getComputedStyle(content).direction === "rtl" ? 1 - ratio : ratio;
  };

  const tabs = computed((): FilesPanelTab[] => {
    const { previews, activeId } = input();
    const files = previews.map(({ id, label, content, pinned }): FilesPanelTab => {
      const connecting = content.kind === "loading";
      const temporary = pinned === false;
      return {
        id,
        label,
        title: content.kind === "file" ? content.path : label,
        className:
          [connecting ? "is-connecting" : "", temporary ? "is-preview" : ""]
            .filter(Boolean)
            .join(" ") || undefined,
        connecting,
        temporary,
        source:
          content.kind === "mcp-app"
            ? { kind: "app", icons: content.launch.entrypoint.icons ?? [] }
            : { kind: "file", filename: label },
      };
    });
    return activeId === null && files.length
      ? [
          {
            id: BROWSE_TAB,
            label: t("chat.sidePanel.files"),
            connecting: false,
            temporary: false,
            source: { kind: "browse" },
          },
          ...files,
        ]
      : files;
  });
  const showBrowser = () => input().onSelect(null);

  return {
    rendered,
    tabs,
    activeTabId: computed(() => {
      const { activeId, previews } = input();
      return activeId ?? (previews.length ? BROWSE_TAB : null);
    }),
    selectTab: (id) => input().onSelect(id === BROWSE_TAB ? null : id),
    async closeTab(id) {
      const { onSelect, onClose, previews } = input();
      if (id === BROWSE_TAB) {
        onSelect(previews.at(-1)?.id ?? null);
      } else {
        await onClose(id);
      }
    },
    showBrowser,
    browseFiles(previewId) {
      const { activeId, sessionKey } = untracked(input);
      if (activeId !== previewId) {
        return;
      }
      showBrowser();
      untracked(() =>
        afterNextRender(
          () => {
            const next = untracked(input);
            if (next.sessionKey === sessionKey && next.activeId === null) {
              untracked(elements.catalog)?.focus();
            }
          },
          { injector },
        ),
      );
    },
    reading,
    catalog: computed(() => ({
      hidden:
        !reading() && rendered().activeId !== null && activePreview()?.catalogVisible !== true,
      inert: reading() && !rendered().treeVisible,
    })),
    pages: computed(() => {
      const { previews, activeId } = rendered();
      return previews.map((preview) => ({
        preview,
        appId: preview.content.kind === "mcp-app" ? preview.id : null,
        hidden: activeId !== preview.id || preview.catalogVisible === true,
      }));
    }),
    registerPage(id, element) {
      pageElements.set(id, element);
      return () => {
        if (pageElements.get(id) === element) {
          pageElements.delete(id);
        }
      };
    },
    treeWidth: treeWidth.asReadonly(),
    columnMinWidth: COLUMN_MIN_WIDTH,
    divider: computed(() => {
      const width = contentWidth();
      if (!reading() || !rendered().treeVisible || width <= COLUMN_MIN_WIDTH * 2) {
        return null;
      }
      return {
        label: `${t("nav.resize")}: ${t("chat.sidePanel.files")}`,
        ratio: mirrored(Math.min(treeWidth(), width - COLUMN_MIN_WIDTH) / width),
        minRatio: COLUMN_MIN_WIDTH / width,
        maxRatio: 1 - COLUMN_MIN_WIDTH / width,
      };
    }),
    measureRatio() {
      const width = elements.content()?.clientWidth;
      return width ? mirrored((elements.catalog()?.getBoundingClientRect().width ?? 0) / width) : 0;
    },
    resizeTree(ratio) {
      const width = elements.content()?.clientWidth;
      if (width) {
        treeWidth.set(mirrored(ratio) * width);
      }
    },
  };
}

/** The part of a page that `chat/side-panel/viewers` shows. */
export type FilesPanelDetail = {
  readonly content: SidebarContent;
  readonly previewId: string;
  readonly onBrowseFiles: () => void;
};
