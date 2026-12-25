import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type OnInit,
  signal,
} from "@angular/core";
import type { ArtifactSummary } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { SessionWorkspaceGetResult, SessionWorkspaceListResult } from "@ui/api/types.ts";
import type { SessionCapability } from "@ui/lib/sessions/index.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import { requestCloseSessionWorkspacePreview } from "@ui/pages/chat/components/chat-session-workspace-reader.ts";
import {
  getSessionWorkspace,
  selectSessionWorkspacePreview,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type {
  SessionWorkspaceArtifacts,
  SessionWorkspaceHost,
} from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import type {
  TranscriptAttachmentEntry,
  TranscriptAttachments,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import {
  ChatFilesPanel,
  ChatOutputsDesktop,
  ChatOutputsMobile,
  type ChatOutputsInput,
  type FilesPanelInput,
  SessionWorkspaceRail,
  WorkspaceBreadcrumb,
} from "../../app/chat/side-panel/files";
import { GalleryState } from "../gallery-state";

const LONG_NAME =
  "quarterly-review-of-regional-calibration-and-extended-verification-final-draft.md";
const TIME = Date.UTC(2026, 11, 24, 15, 30);

type Listing = SessionWorkspaceListResult;
type Entry = NonNullable<Listing["browser"]>["entries"][number];

const entry = (path: string, kind: Entry["kind"] = "file", extra: Partial<Entry> = {}): Entry => ({
  path,
  name: path.split("/").at(-1) ?? path,
  kind,
  updatedAtMs: TIME,
  ...(kind === "file" ? { size: 1_400 + path.length * 731 } : {}),
  ...extra,
});

const FOLDERS: Record<string, readonly Entry[]> = {
  "": [
    entry("docs", "directory"),
    entry("src", "directory"),
    entry("README.md", "file", { sessionKind: "modified" }),
    entry("package.json"),
    entry("logo.svg"),
  ],
  docs: [entry("docs/guide.md"), entry(`docs/${LONG_NAME}`), entry("docs/plan.pdf")],
  src: [
    entry("src/app", "directory"),
    entry("src/index.html"),
    entry("src/main.ts", "file", { sessionKind: "read" }),
  ],
  "src/app": [
    entry("src/app/app.config.ts"),
    entry("src/app/app.css"),
    entry("src/app/app.ts", "file", { sessionKind: "modified" }),
  ],
};

const file = (path: string, kind: Listing["files"][number]["kind"], missing = false) => ({
  path,
  workspacePath: path,
  name: path.split("/").at(-1) ?? path,
  kind,
  missing,
  size: missing ? undefined : 2_048 + path.length * 97,
  updatedAtMs: TIME,
});

const FILES: Listing["files"] = [
  file("src/app/app.ts", "modified"),
  file("README.md", "modified"),
  file(`docs/${LONG_NAME}`, "modified"),
  file("src/main.ts", "read"),
  file("tmp/old-notes.txt", "read", true),
];

const ARTIFACTS: ArtifactSummary[] = [
  {
    id: "report",
    title: "Report.pdf",
    type: "file",
    mimeType: "application/pdf",
    download: { mode: "bytes" },
  },
  { id: "table", title: LONG_NAME, type: "file", download: { mode: "bytes" } },
];

type Scenario = "files" | "empty" | "loading" | "failed" | "search" | "no-matches" | "many";
const never = <T>() => new Promise<T>(() => {});

/** The session's files as the gateway answers them, without a gateway. */
function createHost(scenario: Scenario): SessionWorkspaceHost {
  const sessionKey = `agent:main:${scenario}`;
  const listing = (path: string, search = ""): Listing => {
    const all =
      scenario === "many" && !path
        ? Array.from({ length: 400 }, (_, index) =>
            entry(`record-${String(index + 1).padStart(3, "0")}.json`),
          )
        : (FOLDERS[path] ?? []);
    const found = search
      ? Object.values(FOLDERS)
          .flat()
          .filter(({ name }) => name.includes(search))
      : all;
    return {
      sessionKey,
      root: "/work/field-survey",
      files: scenario === "empty" || scenario === "many" ? [] : [...FILES],
      browser: {
        path,
        ...(search ? { search } : {}),
        entries: scenario === "empty" ? [] : [...found],
        truncated: scenario === "many",
      },
    };
  };
  const sessions = {
    state: { result: null },
    listFiles: async (_key: string, options?: { path?: string; search?: string }) => {
      if (scenario === "loading") {
        return never<Listing>();
      }
      if (scenario === "failed") {
        throw new Error("The gateway could not read the workspace of this session.");
      }
      return listing(options?.path ?? "", options?.search);
    },
    getFile: async (_key: string, requested: string): Promise<SessionWorkspaceGetResult> => {
      const path = requested.replace("/work/field-survey/", "");
      if (path.endsWith(".css")) {
        return never();
      }
      if (path.endsWith(".html")) {
        throw new Error("File is too large to open.");
      }
      return {
        sessionKey,
        root: "/work/field-survey",
        file: {
          ...file(path, "read"),
          previewKind: "text",
          contentEncoding: "utf8",
          content: `// ${path}\nexport const ready = true;\n`,
        },
      };
    },
  };
  const client = {
    request: async () => ({
      artifacts: scenario === "files" || scenario === "search" ? ARTIFACTS : [],
    }),
  };
  return {
    sessionKey,
    sessionWorkspaceReadDisabledReason: null,
    connectionEpoch: 1,
    connected: true,
    // SAFETY: the files store calls request() of the client, and the two functions of the sessions.
    client: client as unknown as GatewayBrowserClient,
    sessions: sessions as unknown as SessionCapability,
    hello: null,
    sidebarContent: null,
    handleOpenSidebar: () => {},
    agentsList: { defaultId: "main", mainKey: "main", scope: "global", agents: [] },
  };
}

const attachment = (index: number, label: string): TranscriptAttachmentEntry => ({
  kind: "attachment",
  key: String(index),
  label,
  item: {
    type: "attachment",
    attachment: { kind: "document", label, mimeType: "text/plain", url: `/none/${index}` },
  },
  options: {},
  timestamp: TIME,
  onShowMessage: () => {},
  onOpenSidebar: () => {},
});
const ATTACHMENTS: TranscriptAttachments = {
  pairingQrExpirations: [],
  refresh: () => ATTACHMENTS,
  entries: [attachment(1, "measurements.txt"), attachment(2, LONG_NAME)],
  coverage: "partial",
  loading: false,
  omittedMedia: false,
};

/** The file browser over a store of its own, so that it can be used. */
@Component({
  selector: "gallery-rail",
  imports: [SessionWorkspaceRail],
  template: `<app-session-workspace-rail [workspace]="props()" />`,
  host: {
    "[attr.data-scenario]": "scenario()",
    "[attr.data-look]": "look()",
    // The place of a panel on a phone, which has the colours of its bar.
    "[class.sidebar-region--mobile-host]": "look() === 'mobile'",
  },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      width: 300px;
      max-width: 100%;
      height: 440px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--panel);
    }

    :host([data-look="mobile"]) {
      width: 366px;
      height: 560px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryRail implements OnInit {
  readonly scenario = input.required<Scenario>();
  readonly look = input<"desktop" | "mobile">("desktop");
  readonly grid = input(false);
  readonly filter = input<SessionWorkspaceProps["filter"]>("all");
  readonly attachments = input(false);

  private readonly destroyRef = inject(DestroyRef);
  protected readonly props = signal<SessionWorkspaceProps | null>(null);

  ngOnInit(): void {
    const host = createHost(this.scenario());
    const workspace = getSessionWorkspace(host);
    workspace.filter = this.filter();
    if (this.scenario() === "search" || this.scenario() === "no-matches") {
      workspace.browserSearch = this.scenario() === "search" ? "app" : "nothing-like-this";
    }
    let display: Partial<NonNullable<SessionWorkspaceProps["sessionFilesDisplay"]>> = {
      view: this.grid() ? "grid" : "list",
    };
    const draw = () => {
      const props = createSessionWorkspaceProps(host, {
        presentation: this.look(),
        expanded: true,
        ...(this.attachments() ? { transcriptAttachments: ATTACHMENTS } : {}),
      });
      this.props.set({
        ...props,
        sessionFilesDisplay: { ...props.sessionFilesDisplay, ...display },
        // The store keeps this in the settings of the browser.
        onSessionFilesDisplayChange: (next) => {
          display = { ...display, ...next };
          draw();
        },
      });
    };
    draw();
    if (workspace.browserSearch && workspace.tree) {
      workspace.tree.searchOpen = true;
    }
    this.destroyRef.onDestroy(sessionWorkspaceForHost(host).subscribe(draw));
  }
}

/** The files panel with files that are open, loading and not available. */
@Component({
  selector: "gallery-files-panel",
  imports: [ChatFilesPanel],
  template: `
    @if (files(); as files) {
      <openclaw-chat-files-panel
        [files]="files"
        [workspace]="props()"
        [browserPresented]="true"
        [renderDetail]="detail"
      />
    }
    <ng-template #detail let-detail>
      <pre tabindex="0">{{
        detail.content.kind === "file" ? detail.content.content : detail.content.kind
      }}</pre>
    </ng-template>
  `,
  host: {
    "[attr.data-look]": "look()",
    "[attr.data-open]": "open()",
    "[class.sidebar-region--mobile-host]": "look() === 'mobile'",
  },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 420px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--panel);
    }

    :host([data-look="mobile"]) {
      width: 366px;
      max-width: 100%;
    }

    pre {
      margin: 0;
      padding: var(--space-4);
      overflow: auto;
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryFilesPanel implements OnInit {
  readonly look = input<"desktop" | "mobile">("desktop");
  readonly open = input.required<string>();

  private readonly destroyRef = inject(DestroyRef);
  protected readonly props = signal<SessionWorkspaceProps | undefined>(undefined);
  protected readonly files = signal<FilesPanelInput | null>(null);

  ngOnInit(): void {
    const host = createHost("files");
    const draw = () => {
      const presentation = this.look();
      const workspace = getSessionWorkspace(host);
      this.props.set(createSessionWorkspaceProps(host, { presentation, expanded: true }));
      this.files.set({
        sessionKey: host.sessionKey,
        previews: workspace.previews,
        activeId: workspace.activePreviewId,
        tabsInHeader: false,
        presentation,
        treeVisible: workspace.tree?.treeVisible ?? true,
        folderView: false,
        onSelect: (id) => selectSessionWorkspacePreview(host, id),
        onClose: (id) => requestCloseSessionWorkspacePreview(host, id),
      });
    };
    // The first file hides the tree. On the desktop it stays open until the next one has loaded.
    const steps = [
      () => this.props()?.onOpenFile("src/app/app.ts", "workspace", "pinned"),
      () => this.props()?.onTreeVisibleChange?.(true),
      () => this.props()?.onOpenFile(this.open(), "workspace", "pinned"),
    ];
    let done = 0;
    const update = () => {
      draw();
      if (done === 0 || getSessionWorkspace(host).previews.length > 0) {
        const step = steps[done++];
        queueMicrotask(() => step?.());
      }
    };
    this.destroyRef.onDestroy(sessionWorkspaceForHost(host).subscribe(update));
    update();
  }
}

type OutputsScenario = "ready" | "empty" | "updating" | "failed";

@Component({
  selector: "gallery-outputs",
  imports: [ChatOutputsDesktop, ChatOutputsMobile],
  template: `
    <div class="desktop"><app-chat-outputs-desktop [outputs]="outputs()" /></div>
    <div class="phone"><app-chat-outputs-mobile [outputs]="outputs()" /></div>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: start;
    }

    .desktop {
      width: 280px;
    }

    .phone {
      width: 340px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryOutputs {
  readonly scenario = input.required<OutputsScenario>();
  protected readonly outputs = computed((): ChatOutputsInput => {
    const scenario = this.scenario();
    const items = scenario === "empty" ? [] : ARTIFACTS;
    const error = scenario === "failed" ? "The gateway did not answer in time." : null;
    const owner: SessionWorkspaceArtifacts = {
      items,
      resolved: true,
      loaded: true,
      loading: scenario === "updating",
      error,
      ...(scenario === "updating" ? { readResult: never<void>() } : {}),
    };
    return {
      artifacts: items,
      artifactRead: owner,
      artifactsError: error,
      dashboard: scenario === "empty" ? null : { title: "Field survey", onOpen: () => {} },
      dashboardError: null,
      onOpenArtifact: () => {},
      onRetryArtifacts: () => {},
      onViewAll: () => {},
    };
  });
}

@Component({
  imports: [GalleryFilesPanel, GalleryOutputs, GalleryRail, GalleryState, WorkspaceBreadcrumb],
  template: `
    <gallery-state label="File browser: files, icons, changed files only, attachments">
      <div class="row">
        <gallery-rail scenario="files" />
        <gallery-rail scenario="files" [grid]="true" />
        <gallery-rail scenario="files" filter="changed" />
        <gallery-rail scenario="search" [attachments]="true" />
      </div>
    </gallery-state>
    <gallery-state label="File browser: many files, no matches, no files, loading, failed">
      <div class="row">
        <gallery-rail scenario="many" />
        <gallery-rail scenario="no-matches" />
        <gallery-rail scenario="empty" />
        <gallery-rail scenario="loading" />
        <gallery-rail scenario="failed" />
      </div>
    </gallery-state>
    <gallery-state label="Phone: files with attachments, search">
      <div class="row">
        <gallery-rail look="mobile" scenario="files" [attachments]="true" />
        <gallery-rail look="mobile" scenario="search" [attachments]="true" />
      </div>
    </gallery-state>
    <gallery-state label="Phone: no files, loading, failed">
      <div class="row">
        <gallery-rail look="mobile" scenario="empty" />
        <gallery-rail look="mobile" scenario="loading" />
        <gallery-rail look="mobile" scenario="failed" />
      </div>
    </gallery-state>
    <gallery-state label="Files panel: an open file">
      <gallery-files-panel open="README.md" />
    </gallery-state>
    <gallery-state label="Files panel: a file that loads, and one that cannot be opened">
      <div class="stack">
        <gallery-files-panel open="src/app/app.css" />
        <gallery-files-panel open="src/index.html" />
      </div>
    </gallery-state>
    <gallery-state label="Files panel on a phone">
      <div class="row">
        <gallery-files-panel look="mobile" open="README.md" />
        <gallery-files-panel look="mobile" open="src/app/app.css" />
        <gallery-files-panel look="mobile" open="src/index.html" />
      </div>
    </gallery-state>
    <gallery-state label="Outputs: ready, updating, failed, none">
      <div class="stack">
        @for (scenario of outputs; track scenario) {
          <gallery-outputs [scenario]="scenario" />
        }
      </div>
    </gallery-state>
    <gallery-state label="Path of a file: 900, 420, 260 and 140 px">
      <div class="stack">
        @for (width of widths; track width) {
          <div class="path" [style.width.px]="width">
            <app-workspace-breadcrumb [path]="path" rootLabel="field-survey" />
          </div>
        }
        <div class="path" [style.width.px]="260">
          <app-workspace-breadcrumb
            path="measurements.txt"
            rootLabel="field-survey"
            sourceLabel="Attachments"
          />
        </div>
      </div>
    </gallery-state>
  `,
  styles: `
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: start;
    }

    .stack {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }

    .path {
      max-width: 100%;
      min-width: 0;
      padding: var(--space-2);
      overflow: hidden;
      border: 1px dashed var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SideFilesSection {
  protected readonly outputs = ["ready", "updating", "failed", "empty"] as const;
  protected readonly widths = [900, 420, 260, 140];
  protected readonly path = `packages/field-survey/src/reports/regional/${LONG_NAME}`;
}
