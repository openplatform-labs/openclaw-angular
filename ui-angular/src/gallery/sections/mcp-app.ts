import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  type Type,
  ViewEncapsulation,
} from "@angular/core";
import type {
  McpAppDiscoverResult,
  McpAppSettings,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import { UserFacingError } from "@ui/lib/connection-error.ts";
import { publishMcpAppContext } from "@ui/lib/mcp-app-context.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { McpAppCatalog, McpAppContextStrip } from "../../app/shared/mcp-app";
import { McpAppPanel } from "../../app/shared/mcp-app/panel/mcp-app-panel";
import { createFakeViewOwner, loadedView } from "../../app/shared/mcp-app/testing/fake-view-owner";
import { createMcpAppApplication } from "../../app/shared/mcp-app/testing/mcp-app-application";
import { McpAppView } from "../../app/shared/mcp-app/view/mcp-app-view";
import { MCP_APP_VIEW } from "../../app/shared/mcp-app/view/mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "../../app/shared/mcp-app/view/mcp-app-view-owner";
import { GalleryState } from "../gallery-state";

const SESSION = { sessionKey: "agent:main:one", agentId: "main" };
const LONG = "Investigate why the nightly build of the documentation takes forty minutes";
const never = () => new Promise<never>(() => undefined);

const picture = (color: string) =>
  `data:image/svg+xml;base64,${btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="20" height="20" rx="5" fill="${color}"/><path d="M5 10h10M10 5v10" stroke="#fff" stroke-width="2"/></svg>`,
  )}`;

/** One violet pixel. */
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPosv8DAAMcAcbsLaRsAAAAAElFTkSuQmCC";

const APPS: McpAppDiscoverResult = {
  servers: [
    {
      serverName: "parts",
      label: "Parts plugin",
      icons: [{ src: picture("#0f62fe") }],
      settings: { readTool: "read", updateTool: "update" },
      entrypoints: [
        {
          title: "Library",
          toolName: "library",
          resourceUri: "ui://parts/library",
          entrypoint: {
            type: "global",
            quickAction: {
              title: "New part",
              icons: [{ src: picture("#198038") }],
              target: { type: "tool", name: "create" },
            },
          },
        },
        {
          title: "Parts tray",
          toolName: "tray",
          resourceUri: "ui://parts/tray",
          entrypoint: { type: "thread" },
        },
        {
          title: "Drawing viewer",
          toolName: "drawing",
          resourceUri: "ui://parts/drawing",
          entrypoint: { type: "file", extensions: [".step"] },
        },
      ],
    },
    {
      serverName: "docs",
      label: `Documentation, ${LONG.toLowerCase()}`,
      entrypoints: [
        {
          title: LONG,
          toolName: "docs",
          resourceUri: "ui://docs/home",
          entrypoint: { type: "global" },
        },
        {
          title: "Outline",
          toolName: "outline",
          resourceUri: "ui://docs/outline",
          entrypoint: { type: "thread" },
        },
      ],
    },
    {
      serverName: "clock",
      label: "World clock",
      settings: { readTool: "read", updateTool: "update" },
      entrypoints: [],
    },
  ],
  onboarding: [{ pluginId: "calendar", title: "Calendar" }],
};

const SETTINGS: McpAppSettings = {
  schema: {
    type: "object",
    properties: {
      name: { type: "string", title: "Name", minLength: 2 },
      unit: {
        type: "string",
        title: "Unit",
        description: "Used for every length in the library.",
        enum: ["Millimetre", "Inch"],
      },
      limit: { type: "integer", title: "Parts in one list", minimum: 1, maximum: 200 },
      drafts: {
        type: "boolean",
        title: "Show drafts",
        description: "Parts that nobody has released yet.",
      },
      token: { type: "string", title: "Folder" },
    },
    required: ["name"],
  },
  values: { name: "Workshop", unit: "Inch", limit: 50, drafts: true, token: "" },
  layout: [
    {
      kind: "group",
      title: "Library",
      items: [
        { kind: "property", property: "name" },
        { kind: "property", property: "unit" },
        { kind: "property", property: "limit" },
        { kind: "property", property: "drafts" },
        { kind: "tool", tool: "sync", title: "Sync now", description: "Reads all parts again." },
      ],
    },
  ],
};

type Answers = Readonly<Record<string, (params: unknown) => unknown>>;
type Case = {
  readonly label: string;
  readonly component: Type<unknown>;
  readonly inputs: Record<string, unknown>;
  readonly injector: Injector;
};

const failure = (message: string) => () => Promise.reject(new Error(message));
const message = {
  title: "Parts library",
  kind: "message" as const,
  text: `Order twelve hex bolts, M8 × 40, and tell me when they arrive.\n\n${LONG}. `.repeat(8),
  messageSummary: {
    excerpt: "Order twelve hex bolts, M8 × 40, and tell me when they arrive.",
    count: 2,
    bytes: 48_200,
  },
};

/** What the MCP apps of `src/app/shared/mcp-app` show, with an app that is only a frame. */
@Component({
  selector: "app-mcp-app-section",
  imports: [GalleryState, NgComponentOutlet],
  template: `
    @for (item of cases; track item.label) {
      <gallery-state [label]="item.label">
        <div class="case">
          <ng-container
            *ngComponentOutlet="item.component; inputs: item.inputs; injector: item.injector"
          />
        </div>
      </gallery-state>
    }
  `,
  styles: ".case { max-width: 640px; }",
  // The sidebar loads it for its rows.
  styleUrl: "../../app/shell/sidebar/frame/styles/nav-item.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class McpAppSection {
  private readonly parent = inject(Injector);
  private readonly owners = new Set<() => void>();

  protected readonly cases: readonly Case[] = [
    this.catalog("Apps page", "global"),
    this.catalog("Apps page, loading", "global", { "mcp.app.discover": never }),
    this.catalog("Apps page, failed", "global", {
      "mcp.app.discover": failure("The plugin host did not answer in time."),
    }),
    this.catalog("Apps page, no apps", "global", { "mcp.app.discover": () => ({ servers: [] }) }),
    this.catalog("Composer", "thread"),
    this.catalog("File", "file", {}, { filePath: "/srv/parts/bolt.step" }),
    this.catalog("Sidebar", "sidebar"),
    this.context("Context of the next message"),
    this.panel("Panel, starting", { "mcp.app.launch": never }),
    this.panel("Panel, failed", {
      "mcp.app.launch": failure("The app parts could not be started."),
    }),
    this.panel("Panel, running", {}),
    this.panel("Panel, its code did not load", {}, {}, false),
    this.panel("Settings", {}, { settings: true }),
    this.panel(
      "Settings, failed",
      { "mcp.app.settings": failure("The tool read failed.") },
      { settings: true },
    ),
    this.view(
      "App that ended",
      { inactive: "ended", error: null },
      { onRelaunch: () => undefined },
    ),
    this.view("App of an earlier session", { inactive: "reconstructed", error: null }),
    this.view("App that failed", {
      inactive: null,
      error: new Error("The app’s display frame wasn’t available."),
    }),
    this.confirmation("App asks to send a message", message),
    this.confirmation("App asks to open a file", {
      title: "Parts library",
      kind: "file",
      text: "/srv/parts/drawings/2026/bolt-m8x40.step",
    }),
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.owners.forEach((dispose) => dispose()));
  }

  private create(answers: Answers, loads = true, owner = createFakeViewOwner()) {
    const all: Answers = {
      "mcp.app.discover": () => APPS,
      "mcp.app.launch": () => ({ viewId: "view-one" }),
      "mcp.app.settings": () => SETTINGS,
      ...answers,
    };
    // SAFETY: the MCP apps only send requests.
    const client = {
      request: async (method: string, params: unknown) => all[method]?.(params) ?? {},
    } as unknown as GatewayBrowserClient;
    const { context } = createMcpAppApplication(client);
    const injector = Injector.create({
      parent: this.parent,
      providers: [
        { provide: APPLICATION_CONTEXT, useValue: context },
        { provide: MCP_APP_VIEW_OWNER, useValue: owner.create },
        {
          provide: MCP_APP_VIEW,
          useValue: loadedView(McpAppView, async () => {
            if (!loads) {
              throw new UserFacingError("The code of the app view could not be loaded.");
            }
          }),
        },
      ],
    });
    return { client, injector };
  }

  private catalog(
    label: string,
    surface: string,
    answers: Answers = {},
    inputs: Record<string, unknown> = {},
  ): Case {
    const { injector } = this.create(answers);
    return {
      label,
      component: McpAppCatalog,
      inputs: { ...SESSION, surface, ...inputs },
      injector,
    };
  }

  private context(label: string): Case {
    const { client, injector } = this.create({});
    publishMcpAppContext(client, {
      ...SESSION,
      viewId: "view-one",
      title: "Library",
      state: {
        updateId: "one",
        content: [
          { type: "text", text: "bolt", _meta: { "openai/title": "Hex bolt, M8 × 40" } },
          { type: "image", mimeType: "image/png", data: PNG },
          { type: "text", text: "long", _meta: { "openai/title": LONG } },
        ],
        structuredContent: { selected: 1 },
      },
    });
    return { label, component: McpAppContextStrip, inputs: SESSION, injector };
  }

  private panel(
    label: string,
    answers: Answers,
    detail: Partial<McpAppOpenDetail> = {},
    loads = true,
  ): Case {
    const { client, injector } = this.create(answers, loads);
    const launch = {
      ...SESSION,
      owner: client,
      serverName: "parts",
      entrypoint: APPS.servers[0]!.entrypoints[0]!,
      ...detail,
    };
    return {
      label,
      component: McpAppPanel,
      inputs: { launch, observeRetirement: () => () => undefined },
      injector,
    };
  }

  private view(
    label: string,
    state: Parameters<typeof createFakeViewOwner>[0],
    inputs: Record<string, unknown> = {},
  ): Case {
    const { injector } = this.create({}, true, createFakeViewOwner(state));
    return {
      label,
      component: McpAppView,
      inputs: { ...SESSION, viewId: "view-one", title: "Parts library", ...inputs },
      injector,
    };
  }

  private confirmation(
    label: string,
    question: Pick<
      Parameters<ReturnType<typeof createFakeViewOwner>["confirmation"]["request"]>[0],
      "title" | "text" | "kind" | "messageSummary"
    >,
  ): Case {
    const owner = createFakeViewOwner();
    const { injector } = this.create({}, true, owner);
    const frame = document.createElement("iframe");
    void owner.confirmation.request({ ...question, frame, isCurrent: () => true });
    this.owners.add(() => owner.confirmation.cancel());
    return {
      label,
      component: McpAppView,
      inputs: { ...SESSION, viewId: "view-one", title: "Parts library" },
      injector,
    };
  }
}
