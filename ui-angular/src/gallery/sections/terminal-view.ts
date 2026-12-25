import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createDockLayout } from "@ui/components/dock-layout.ts";
import { createDockPanelLayout } from "@ui/components/dock-panel-layout.ts";
import type { TerminalSessionInfo } from "@ui/components/terminal/terminal-connection.ts";
import type { TerminalUploadProgress } from "../../app/docks/terminal/panel-upload";
import type { TerminalSessionTab } from "../../app/docks/terminal/renderer";
import type { TerminalPanelView as PanelView } from "../../app/docks/terminal/terminal-panel";
import { TerminalPanelView } from "../../app/docks/terminal/terminal-panel-view";
import { createTerminalPresentation } from "../../app/docks/terminal/terminal-presentation";
import { GalleryState } from "../gallery-state";

type Placement = "bottom" | "right" | "main";
type Tab = Pick<TerminalSessionTab, "shellName" | "status"> & Partial<TerminalSessionTab>;

type Scene = {
  dock?: Placement;
  embedded?: boolean;
  fullscreen?: boolean;
  hosted?: boolean;
  mobile?: boolean;
  connected?: boolean;
  connecting?: boolean;
  tabs?: readonly Tab[];
  error?: { text: string; retry?: () => void };
  /** The list of sessions is open. */
  picker?: "loading" | readonly TerminalSessionInfo[];
  draft?: string;
  attachments?: readonly string[];
  dropping?: boolean;
  upload?: Partial<TerminalUploadProgress>;
};

const OUTPUT = `~/projects/openclaw main
$ pnpm test src/cron
 ✓ src/cron/schedule.test.ts (14 tests) 210ms
 ✓ src/cron/service.test.ts (31 tests) 1.2s

 Test Files  2 passed (2)
      Tests  45 passed (45)
~/projects/openclaw main
$ `;

const CWD = "/Users/molty/projects/openclaw/packages/gateway/src/control-ui";
const ONE: readonly Tab[] = [{ shellName: "zsh", status: "live" }];
const SOME: readonly Tab[] = [
  { shellName: "zsh", status: "live" },
  { shellName: "deploy", status: "live", agentOwned: true },
  { shellName: "node", status: "exited", exitReason: "process_exit", exitCode: 1 },
];

const session = (sessionId: string, more: Partial<TerminalSessionInfo> = {}) => ({
  sessionId,
  agentId: "main",
  shell: "/bin/zsh",
  cwd: "/Users/molty/projects/openclaw",
  confined: false,
  attached: true,
  createdAtMs: 1,
  ...more,
});
const SESSIONS: readonly TerminalSessionInfo[] = [
  session("gateway-1"),
  session("build", { title: "Release build", agentId: "ops", attached: false }),
  session("long", {
    title: "Preview · international release documentation · German",
    cwd: CWD,
    attached: false,
  }),
];

const silent = { subscribe: () => () => {} };
// SAFETY: the presentation reads no other member.
const context = {
  agents: {
    ...silent,
    state: {
      agentsList: {
        agents: [
          { id: "main", name: "Molty" },
          { id: "ops", name: "Release Engineering" },
        ],
      },
    },
  },
  agentIdentity: { ...silent, get: () => undefined },
} as unknown as ApplicationContext;

let scenes = 0;

/** A panel in one state, without a gateway or an emulator behind it. Its buttons do nothing. */
@Component({
  selector: "gallery-terminal",
  imports: [TerminalPanelView],
  template: `<app-terminal-panel-view [view]="view()" [presentation]="presentation" />`,
  styles: `
    :host {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryTerminal {
  readonly scene = input.required<Scene>();

  readonly #revision = signal(0);
  readonly #layout = createDockLayout<Placement>({
    layout: createDockPanelLayout<Placement>({
      storageKey: `gallery.terminal-view.${(scenes += 1)}`,
      minHeight: 140,
      minWidth: 320,
      defaultDock: "bottom",
      supportedDocks: ["bottom", "right", "main"],
      defaultHeight: 270,
      defaultWidth: 400,
    }),
    reservationPrefix: `gallery-terminal-${scenes}`,
    isAvailable: () => true,
    notify: () => this.#revision.update((value) => value + 1),
  });
  protected readonly view = computed((): PanelView => {
    this.#revision();
    return createView(this.scene(), this.#layout);
  });
  protected readonly presentation = createTerminalPresentation({ view: this.view }, { context });

  constructor() {
    this.#layout.connect();
    this.#layout.setOpen(true, false);
    effect(() => this.#layout.setDock(this.scene().dock ?? "bottom", false));
    inject(DestroyRef).onDestroy(() => this.#layout.dispose());
  }
}

function createView(scene: Scene, dockLayout: ReturnType<typeof createDockLayout<Placement>>) {
  const { embedded = false, fullscreen = false, connected = true, mobile = false } = scene;
  const nothing = () => {};
  const tabs = (scene.tabs ?? ONE).map((tab, index) => {
    const host = document.createElement("div");
    host.className = "tp-host";
    host.style.display = index === 0 ? "block" : "none";
    const output = host.appendChild(document.createElement("pre"));
    output.className = "output";
    output.textContent = tab.status === "connecting" ? "" : OUTPUT;
    return {
      id: `tab-${index}`,
      sequence: index + 1,
      agentId: "main",
      cwd: CWD,
      gatewaySessionId: `gateway-${index + 1}`,
      host,
      ...tab,
    };
  });
  const activeTab = tabs[0];
  const progress = scene.upload && {
    state: "uploading",
    fileName: "quarterly-report-with-a-very-long-name-final-version-3.pdf",
    current: 2,
    total: 3,
    completed: 1,
    error: null,
    retryable: false,
    canInsert: false,
    ...scene.upload,
  };
  const listed = Array.isArray(scene.picker) ? scene.picker : [];
  // SAFETY: a stand-in with every member that the view and its presentation use.
  return {
    open: true,
    embedded,
    fullscreen,
    hosted: scene.hosted ?? false,
    mobile,
    activeTab,
    draft: scene.draft ?? "",
    attachments: (scene.attachments ?? []).map((name) => ({ name, path: `/tmp/${name}` })),
    mode: embedded ? "embedded" : fullscreen ? "fullscreen" : dockLayout.dock,
    dockLayout,
    tabs,
    activeId: activeTab?.id ?? null,
    booting: false,
    connected,
    connecting: scene.connecting ?? activeTab?.status === "connecting",
    error: scene.error ?? null,
    dockDisabled: false,
    upload: {
      uploadsEnabled: () => true,
      hasPendingBatch: () => progress !== undefined,
      hasActiveTab: () => activeTab?.status === "live",
      dragActive: () => scene.dropping ?? false,
      progress: () => progress ?? null,
      retry: nothing,
      cancel: nothing,
      insertCompleted: nothing,
      chooseFiles: nothing,
      handlePaste: nothing,
      handleDragEnter: nothing,
      handleDragOver: nothing,
      handleDragLeave: nothing,
      handleDrop: nothing,
      handleFileSelection: nothing,
    },
    picker: {
      connected,
      hosted: embedded,
      open: () => scene.picker !== undefined,
      hidden: () => false,
      sessions: () => listed,
      loading: () => scene.picker === "loading",
      currentSessionIds: new Set(["gateway-1"]),
      triggerRef: nothing,
      hostedTriggerRef: nothing,
      menuRef: nothing,
      refreshRef: nothing,
      onToggle: nothing,
      onDismiss: nothing,
      onFocusOut: nothing,
      onRefresh: nothing,
      onAttach: nothing,
    },
    viewportRef: (viewport: HTMLElement | undefined) =>
      viewport?.append(...tabs.map((tab) => tab.host)),
    fileInputRef: nothing,
    onRemoveAttachment: nothing,
    onDraft: nothing,
    onSubmit: nothing,
    onSelect: nothing,
    onClose: nothing,
    onNew: nothing,
    onDock: nothing,
    onOpenFullscreen: nothing,
    onHide: nothing,
  } as unknown as PanelView;
}

const retry = () => {};

@Component({
  selector: "gallery-terminal-view",
  imports: [GalleryState, GalleryTerminal],
  template: `
    @for (group of groups; track group.label) {
      <gallery-state [label]="group.label">
        <div [class]="group.layout">
          @for (item of group.scenes; track item.label) {
            <figure>
              <figcaption>{{ item.label }}</figcaption>
              <div class="window" [class.phone]="item.scene.mobile">
                <gallery-terminal [scene]="item.scene" />
              </div>
            </figure>
          }
        </div>
      </gallery-state>
    }
  `,
  styles: `
    /* The docks are fixed to the window. Here the box takes its place. */
    .window {
      position: relative;
      display: flex;
      contain: layout paint;
      height: 380px;
      border: 1px solid var(--border);
      background: var(--bg-content);

      &.phone {
        max-width: 390px;
      }
    }

    .wide {
      display: grid;
      gap: var(--space-4);
    }

    .boxes {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
      gap: var(--space-4);
    }

    figure {
      min-width: 0;
      margin: 0;
    }

    figcaption {
      margin-block-end: 4px;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    :host ::ng-deep .output {
      margin: 0;
      color: var(--text);
      font: 13px / 1.35 var(--mono);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TerminalViewSection {
  protected readonly groups: readonly {
    label: string;
    layout: "wide" | "boxes";
    scenes: readonly { label: string; scene: Scene }[];
  }[] = [
    {
      label: "Dock at the bottom",
      layout: "wide",
      scenes: [
        { label: "Several shells", scene: { tabs: SOME } },
        { label: "List of sessions", scene: { tabs: SOME, picker: SESSIONS } },
      ],
    },
    {
      label: "Dock at the side and over the page",
      layout: "wide",
      scenes: [
        { label: "Right", scene: { dock: "right", tabs: ONE } },
        { label: "Right, list of sessions", scene: { dock: "right", picker: SESSIONS } },
        { label: "Over the page", scene: { dock: "main", tabs: SOME } },
      ],
    },
    {
      label: "Dock on a phone",
      layout: "boxes",
      scenes: [
        { label: "Bottom", scene: { mobile: true, tabs: SOME } },
        { label: "List of sessions", scene: { mobile: true, dock: "main", picker: SESSIONS } },
      ],
    },
    {
      label: "Connection and errors",
      layout: "boxes",
      scenes: [
        {
          label: "Connecting",
          scene: { dock: "main", tabs: [{ shellName: null, status: "connecting" }] },
        },
        { label: "No shell", scene: { dock: "main", tabs: [] } },
        { label: "Connection lost", scene: { dock: "main", connected: false } },
        {
          label: "Error with another try",
          scene: {
            dock: "main",
            tabs: [],
            error: {
              text: "Couldn’t connect to this terminal session. Try again.: gateway timeout after 30000ms",
              retry,
            },
          },
        },
        {
          label: "Error while the connection is lost",
          scene: { dock: "main", connected: false, error: { text: "No canvas", retry } },
        },
      ],
    },
    {
      label: "Files",
      layout: "boxes",
      scenes: [
        { label: "Drop", scene: { dock: "main", dropping: true } },
        { label: "Uploading", scene: { dock: "main", upload: {} } },
        {
          label: "Failed",
          scene: {
            dock: "main",
            upload: {
              state: "failed",
              error: "Connection to the gateway was lost.",
              retryable: true,
              canInsert: true,
            },
          },
        },
        {
          label: "Failed on a phone",
          scene: {
            dock: "main",
            mobile: true,
            upload: {
              state: "failed",
              error: "Couldn’t upload movie.mov. Choose a file no larger than 16 MiB.",
              retryable: true,
              canInsert: true,
            },
          },
        },
      ],
    },
    {
      label: "Embedded",
      layout: "boxes",
      scenes: [
        { label: "Page of its own", scene: { embedded: true, fullscreen: true, tabs: SOME } },
        {
          label: "In a chat, which has the tabs",
          scene: {
            embedded: true,
            hosted: true,
            draft: "git log --oneline",
            attachments: ["notes.txt", "a-screenshot-with-a-long-name-2026-12-25.png"],
          },
        },
        { label: "Sessions", scene: { embedded: true, hosted: true, picker: SESSIONS } },
        { label: "Reading the sessions", scene: { embedded: true, picker: "loading" } },
        { label: "No sessions", scene: { embedded: true, tabs: [], picker: [] } },
        { label: "Nothing open", scene: { embedded: true, tabs: [] } },
        {
          label: "Uploading above the input",
          scene: { embedded: true, hosted: true, upload: {} },
        },
        {
          label: "Ended",
          scene: {
            embedded: true,
            fullscreen: true,
            tabs: [{ shellName: "zsh", status: "exited", exitReason: "process_exit", exitCode: 0 }],
          },
        },
      ],
    },
    {
      label: "Embedded on a phone",
      layout: "boxes",
      scenes: [
        {
          label: "Terminal",
          scene: { embedded: true, hosted: true, mobile: true, attachments: ["notes.txt"] },
        },
        {
          label: "Sessions",
          scene: { embedded: true, hosted: true, mobile: true, picker: SESSIONS },
        },
        {
          label: "No sessions",
          scene: { embedded: true, hosted: true, mobile: true, tabs: [], picker: [] },
        },
        {
          label: "Nothing open",
          scene: { embedded: true, hosted: true, mobile: true, tabs: [] },
        },
      ],
    },
  ];
}
