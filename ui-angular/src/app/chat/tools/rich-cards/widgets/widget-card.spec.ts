import { ChangeDetectionStrategy, Component, inject, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { WIDGET_PROMPT_EVENT } from "@ui/components/mcp-app-pane-events.ts";
import { bumpCanvasWidgetFrameConnectionGeneration } from "@ui/lib/chat/canvas-widget-frame-generation.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { stubTargetRetainingObserver } from "@ui/test-helpers/resize-observer.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ToastService } from "../../../../core/toasts/toast.service";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import {
  createFakeViewOwner,
  loadedView,
} from "../../../../shared/mcp-app/testing/fake-view-owner";
import { createMcpAppContext } from "../../../../shared/mcp-app/testing/mcp-app-context";
import { McpAppView } from "../../../../shared/mcp-app/view/mcp-app-view";
import {
  type LazyMcpAppViewSource,
  MCP_APP_VIEW,
} from "../../../../shared/mcp-app/view/mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "../../../../shared/mcp-app/view/mcp-app-view-owner";
import { TranscriptRowContext } from "../../../transcript/engine/transcript-row-context";
import { flush, settle, waitFor } from "../../cards/testing/settle";
import { mountView } from "../testing/mount-view";
import {
  actionButton,
  boardProvider,
  canvasPreview,
  connectedGateway,
  documentPreview,
  initializeWidgetFrame,
  menuItems,
  mountWidgetCard,
  openActions,
  pinButton,
  withContext,
} from "../testing/widget-cards";
import { AssistantViewPreview, ToolPreview } from "./tool-preview";
import type { WidgetCardOptions } from "./widget-card-types";

const SESSION_KEY = "agent:main:main";
const SNAPSHOT = "data:image/png;base64,AAAA";
const menuLabels = (host: HTMLElement) => menuItems(host).map((item) => item.textContent?.trim());

/** What an MCP app needs around its card, with a stand-in for what runs it. */
function appProviders(view: LazyMcpAppViewSource) {
  const runs = createFakeViewOwner();
  TestBed.configureTestingModule({
    providers: [
      { provide: MCP_APP_VIEW, useValue: view },
      { provide: MCP_APP_VIEW_OWNER, useValue: runs.create },
      { provide: APPLICATION_CONTEXT, useValue: createMcpAppContext(vi.fn()).context },
    ],
  });
  return { runs, providers: [] };
}

async function choose(host: HTMLElement, label: string): Promise<void> {
  await openActions(host);
  menuItems(host)
    .find((item) => item.textContent?.trim() === label)!
    .click();
  flush();
}

/** Plays the page in a frame that is asked for a picture of itself. */
function answerSnapshots(frame: HTMLIFrameElement) {
  return vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation((data: unknown) => {
    const request = data as { type?: string; id?: string };
    if (request.type === "openclaw:widget-snapshot-request") {
      window.dispatchEvent(
        new MessageEvent("message", {
          source: frame.contentWindow,
          data: { type: "openclaw:widget-snapshot", id: request.id, dataUrl: SNAPSHOT },
        }),
      );
    }
  });
}

function recordDownloads() {
  const downloads: { name: string; href: string }[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, href: this.href });
  });
  return downloads;
}

afterEach(async () => {
  await vi.dynamicImportSettled();
  document.body.replaceChildren();
  delete document.documentElement.dataset["themeMode"];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Widget card", () => {
  it("retains saved geometry while active widget content waits for admission", () => {
    const preview = documentPreview("saved-widget", { sandbox: "strict" });
    const widgetLayout = {
      read: vi.fn(() => 700),
      readRows: () => undefined,
      write: vi.fn(),
      writeRows: vi.fn(),
      invalidateRow: vi.fn(),
    };
    const { host, show } = mountWidgetCard(preview, { mediaReadAllowed: false, widgetLayout });
    const shell = host.querySelector('[data-content-kind="canvas-html"]');
    expect(shell).not.toBeNull();
    expect(
      shell?.querySelector<HTMLElement>(".chat-tool-card__preview-panel div")?.style.minHeight,
    ).toBe("700px");
    expect(host.querySelector("iframe")).toBeNull();
    expect(actionButton(host)).toBeNull();

    show(preview, { mediaReadAllowed: true, widgetLayout });
    expect(host.querySelector('[data-content-kind="canvas-html"]')).toBe(shell);
    expect(host.querySelector("iframe")?.style.height).toBe("700px");
  });

  it.each(["transcript", "strict transcript"] as const)(
    "retains the %s document through a blip and retires it on identity or access change",
    async (surface) => {
      const client = { request: vi.fn() } as unknown as ApplicationGatewaySnapshot["client"];
      const hello: ApplicationGatewaySnapshot["hello"] = {
        type: "hello-ok",
        protocol: 1,
        auth: { role: "operator", scopes: ["operator.read"], recoveryScope: "reader-a" },
      };
      const fixture = createApplicationGateway();
      fixture.publish({
        ...fixture.gateway.snapshot,
        client,
        hello,
        phase: "connected",
        canvasPluginSurfaceUrl: "https://canvas.test/__openclaw__/cap/one",
        sessionKey: "agent:main:test",
      });
      const preview = documentPreview("cv_retained", {
        sandbox: surface === "strict transcript" ? "strict" : "scripts",
      });
      const options = (): WidgetCardOptions => ({
        canvasPluginSurfaceUrl: fixture.gateway.snapshot.canvasPluginSurfaceUrl,
      });
      const { host, show } = mountWidgetCard(
        preview,
        options(),
        withContext({ gateway: fixture.gateway }),
      );
      const frame = () => host.querySelector<HTMLIFrameElement>("iframe");
      const original = frame()!;
      const src = original.getAttribute("src");
      expect(src).toContain("/cap/one/");
      original.contentDocument!.open();
      original.contentDocument!.write('<input value="draft">');
      original.contentDocument!.close();
      const draft = original.contentDocument!.querySelector("input")!;
      draft.value = "unsaved work";
      original.dispatchEvent(new Event("load"));
      const prompts = vi.fn();
      host.addEventListener(WIDGET_PROMPT_EVENT, prompts);
      let expectPrompts: (count: number) => Promise<void> = async () => {};
      if (surface === "transcript") {
        const channel = initializeWidgetFrame(original, true);
        original.checkVisibility = () => true;
        original.focus();
        expectPrompts = async (count) => {
          await new Promise<void>((resolve) => {
            channel.port2.addEventListener("message", () => resolve(), { once: true });
            channel.port1.postMessage({ type: "openclaw:widget-prompt", prompt: "Keep working" });
          });
          expect(prompts).toHaveBeenCalledTimes(count);
        };
      }
      await expectPrompts(1);
      const publish = (patch: Partial<ApplicationGatewaySnapshot>) => {
        bumpCanvasWidgetFrameConnectionGeneration();
        fixture.publish({ ...fixture.gateway.snapshot, ...patch });
        show(preview, options());
      };
      publish({ phase: "reconnecting", hello: null, canvasPluginSurfaceUrl: null });
      expect(frame()).toBe(original);
      expect(original.getAttribute("src")).toBe(src);
      await expectPrompts(1);
      publish({
        phase: "connected",
        hello,
        canvasPluginSurfaceUrl: "https://canvas.test/__openclaw__/cap/two",
      });
      expect(frame()).toBe(original);
      expect(original.getAttribute("src")).toBe(src);
      expect(original.contentDocument!.querySelector("input")).toBe(draft);
      expect(draft.value).toBe("unsaved work");
      await expectPrompts(2);
      publish({ client: { request: vi.fn() } as unknown as ApplicationGatewaySnapshot["client"] });
      expect(frame()).not.toBe(original);
      publish({ hello: { ...hello, auth: { role: "operator", scopes: [] } } });
      expect(frame()).toBeNull();
    },
  );

  it("retains video playback through title changes after the player loads", async () => {
    stubTargetRetainingObserver("ResizeObserver");
    const preview = {
      ...canvasPreview,
      title: "Synthetic video",
      url: "https://youtu.be/AbCdEfGhI_1",
    };
    const { host, show } = mountWidgetCard(preview, { sessionKey: "agent:main:video" });
    const link = host.querySelector<HTMLAnchorElement>(".chat-tool-card__video-link");
    expect(link?.href).toContain("AbCdEfGhI_1");
    expect(link?.textContent?.trim()).toBe("Synthetic video");
    const play = () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="Play Synthetic video"]');
    await waitFor(() => expect(play()).not.toBeNull());
    play()!.click();
    flush();
    const frame = host.querySelector("iframe");
    expect(frame).not.toBeNull();

    show({ ...preview, title: "Updated video title" }, { sessionKey: "agent:main:video" });

    expect(host.querySelector("iframe")).toBe(frame);
    expect(frame?.title).toBe("YouTube player: Updated video title");
  });

  it("exports the current raw frame after replacing its URL", async () => {
    const downloads = recordDownloads();
    const preview = documentPreview("cv_export_one", { title: "Raw widget" });
    const { host, show } = mountWidgetCard(preview);
    const first = host.querySelector("iframe")!;
    const firstRequests = answerSnapshots(first);
    await choose(host, "Download as image");
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]).toEqual({ name: "Raw-widget.png", href: SNAPSHOT });

    show({ ...preview, url: "/__openclaw__/canvas/documents/cv_export_two/index.html" });
    const current = host.querySelector("iframe")!;
    expect(current).not.toBe(first);
    expect(first.isConnected).toBe(false);
    firstRequests.mockClear();
    const requests = answerSnapshots(current);
    await choose(host, "Download as image");
    await waitFor(() => expect(downloads).toHaveLength(2));
    expect(requests).toHaveBeenCalled();
    expect(firstRequests).not.toHaveBeenCalled();
  });

  it("says when an image cannot be made", async () => {
    const toasts = vi.spyOn(ToastService.prototype, "show").mockReturnValue(true);
    const { host } = mountWidgetCard(documentPreview("cv_broken", { title: "Broken" }));
    const frame = host.querySelector("iframe")!;
    vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation((data: unknown) => {
      if ((data as { type?: string }).type === "openclaw:widget-snapshot-request") {
        throw new Error("Synthetic snapshot failure");
      }
    });
    await choose(host, "Download as image");
    await waitFor(() =>
      expect(toasts).toHaveBeenCalledWith(expect.objectContaining({ severity: "error" })),
    );
  });

  it("reads the managed export frame and document when the action is selected", async () => {
    const downloads = recordDownloads();
    const fixture = createApplicationGateway();
    const { host } = mountWidgetCard(
      documentPreview("cv_export_managed", {
        title: "Managed widget",
        viewId: "cv_export_managed",
      }),
      undefined,
      withContext({ gateway: fixture.gateway }),
    );
    await waitFor(() => expect(host.querySelector("openclaw-canvas-widget-view")).not.toBeNull());
    const widget = host.querySelector("openclaw-canvas-widget-view")!;
    const previewFrame = document.createElement("iframe");
    document.body.append(previewFrame);
    Object.defineProperties(widget, {
      previewFrame: { configurable: true, get: () => previewFrame },
      documentHtml: { configurable: true, get: () => "<!doctype html><title>Managed</title>" },
    });
    const requests = answerSnapshots(previewFrame);
    await choose(host, "Download as image");
    await waitFor(() =>
      expect(downloads).toEqual([{ name: "Managed-widget.png", href: SNAPSHOT }]),
    );
    expect(requests).toHaveBeenCalledOnce();
  });

  it("keeps theme delivery attached to a retained mounted frame", async () => {
    const { host } = mountWidgetCard(
      documentPreview("unused", { url: "https://example.test/theme-widget" }),
      { allowExternalEmbedUrls: true },
    );
    const frame = host.querySelector("iframe")!;
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    frame.dispatchEvent(new Event("load"));
    frame.className = "";
    post.mockClear();

    document.documentElement.dataset["themeMode"] = "light";
    await Promise.resolve();
    expect(host.querySelector("iframe")).toBe(frame);
    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ type: "openclaw:widget-theme", mode: "light" }),
      "*",
    );
  });

  it.each([true, false])("rotates capabilities with an initialized=%s frame", (initialized) => {
    const preview = documentPreview("cv_surface_lease_one");
    const capability = (name: string): WidgetCardOptions => ({
      canvasPluginSurfaceUrl: `https://canvas.test/__openclaw__/cap/${name}`,
    });
    const { host, show, unmount } = mountWidgetCard(preview, capability("one"));
    const original = host.querySelector("iframe")!;
    const originalSrc = original.getAttribute("src");
    expect(originalSrc).toContain("/__openclaw__/cap/one/");
    if (initialized) {
      initializeWidgetFrame(original);
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "openclaw:widget-size", height: 48 },
          source: original.contentWindow,
        }),
      );
      flush();
      expect(original.style.height).toBe("48px");
      show(preview, capability("one"));
      expect(original.getAttribute("style")).toContain("48px");
    } else {
      original.dispatchEvent(new Event("load"));
    }
    show(preview, capability("two"));
    const current = host.querySelector("iframe")!;
    expect(current === original).toBe(initialized);
    if (initialized) {
      expect(current.getAttribute("src")).toBe(originalSrc);
      expect(current.getAttribute("style")).toContain("48px");
    } else {
      expect(current.getAttribute("src")).toContain("/__openclaw__/cap/two/");
      initializeWidgetFrame(current);
    }
    show(preview, capability("three"));
    expect(host.querySelector("iframe")).toBe(current);
    expect(current.getAttribute("src")).toContain(
      `/__openclaw__/cap/${initialized ? "one" : "two"}/`,
    );

    unmount();
    const again = mountWidgetCard(preview, capability("two"));
    const remounted = again.host.querySelector("iframe")!;
    expect(remounted).not.toBe(current);
    expect(remounted.getAttribute("src")).toContain("/__openclaw__/cap/two/");
    initializeWidgetFrame(remounted);

    bumpCanvasWidgetFrameConnectionGeneration();
    again.show(preview, capability("three"));
    expect(again.host.querySelector("iframe")).toBe(remounted);
  });

  it("ignores a size that did not come from its own frame", () => {
    const { host } = mountWidgetCard(documentPreview("cv_size", { preferredHeight: 300 }));
    const frame = host.querySelector("iframe")!;
    initializeWidgetFrame(frame);
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: "openclaw:widget-size", height: 900 },
        source: window,
      }),
    );
    flush();
    expect(frame.style.height).toBe("300px");
  });

  it("unloads an external frame when external embeds become disallowed", () => {
    const preview = documentPreview("external-policy", {
      viewId: "external-policy",
      url: "https://example.test/widget",
    });
    const { host, show } = mountWidgetCard(preview, { allowExternalEmbedUrls: true });
    const allowed = host.querySelector("iframe");
    expect(allowed?.getAttribute("src")).toBe("https://example.test/widget");

    show(preview, { allowExternalEmbedUrls: false });
    expect(host.querySelector("iframe")).not.toBe(allowed);
    expect(host.querySelector("iframe")?.hasAttribute("src")).toBe(false);
  });

  it("offers an image for a canvas, raw details for another page, and nothing for unknown kinds", async () => {
    const canvas = mountWidgetCard(
      documentPreview("cv_dispatch", { preferredHeight: 320, sandbox: undefined }),
    );
    expect(canvas.host.querySelector("iframe.chat-tool-card__preview-frame")).not.toBeNull();
    await openActions(canvas.host);
    expect(menuLabels(canvas.host)).toEqual(["Copy as image", "Download as image"]);

    const external = mountWidgetCard(
      { ...canvasPreview, url: "https://example.test/widget" },
      { allowExternalEmbedUrls: true, rawText: "external raw payload" },
    );
    await openActions(external.host);
    expect(menuLabels(external.host)).toEqual(["Show raw details"]);

    const unknown = mountWidgetCard({ kind: "unknown" } as never);
    expect(unknown.host.textContent).toBe("");
    expect(unknown.host.querySelector(".chat-tool-card__preview, iframe")).toBeNull();
  });

  it("runs an MCP app in its card, and keeps its height with the row", async () => {
    const { providers, runs } = appProviders(loadedView(McpAppView));
    const write = vi.fn((_key: string, height: number | null) => height ?? undefined);
    const widgetLayout = { read: vi.fn(), write } as unknown as WidgetCardOptions["widgetLayout"];
    const preview = { ...canvasPreview, mcpApp: { viewId: "view-dispatch" } };
    const { host, show } = mountWidgetCard(preview, { sessionKey: SESSION_KEY }, providers);
    const app = host.querySelector("mcp-app-view")!;
    expect(app).toMatchObject({
      sessionKey: SESSION_KEY,
      viewId: "view-dispatch",
      height: 600,
      title: "MCP app",
      displayMode: "inline",
    });
    expect(runs.calls).toContain("start");
    expect(host.querySelector(".chat-tool-card__preview")?.getAttribute("data-content-kind")).toBe(
      "mcp-app",
    );
    expect(actionButton(host)).toBeNull();

    const sized = { ...preview, title: " Weather ", preferredHeight: 480 };
    show(sized, { sessionKey: SESSION_KEY, widgetLayout });
    expect(host.querySelector("mcp-app-view")).toBe(app);
    expect(app).toMatchObject({ height: 480, title: "Weather" });
    app.onHeightChange?.(320, true);
    expect(write).toHaveBeenCalledWith(expect.any(String), 320, undefined, true);

    show(sized, { sessionKey: SESSION_KEY, rawText: "raw app payload" });
    expect(actionButton(host)).not.toBeNull();
    show(sized, { sessionKey: SESSION_KEY, mediaReadAllowed: false });
    expect(host.querySelector("mcp-app-view")).toBeNull();
    expect(runs.calls).toContain("dispose");
  });

  // From ui/src/pages/chat/components/widget-registration.test.tsx.
  it("keeps its actions while the code of an MCP app loads", async () => {
    const view = Promise.withResolvers<typeof McpAppView>();
    const { providers } = appProviders({
      ...lazyComponent(() => view.promise),
      preload: async () => undefined,
    });
    const { host } = mountWidgetCard(
      { ...canvasPreview, mcpApp: { viewId: "synthetic-app" } },
      { sessionKey: SESSION_KEY, rawText: "Synthetic details" },
      providers,
    );
    const actions = actionButton(host);
    expect(actions?.disabled).toBe(false);
    expect(host.querySelector("mcp-app-view")).toBeNull();
    expect(host.querySelector<HTMLElement>("app-lazy-mcp-app-view > div")?.style.minHeight).toBe(
      "600px",
    );
    view.resolve(McpAppView);
    await waitFor(() => expect(host.querySelector("mcp-app-view")).not.toBeNull());
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(actionButton(host)).toBe(actions);
  });

  // From ui/src/pages/chat/components/chat-message.mcp-app.test.ts.
  it("shows the raw details of an MCP app from its menu", async () => {
    const { host } = mountView(
      AssistantViewPreview,
      {
        preview: { ...canvasPreview, mcpApp: { viewId: "view-mcp-raw" } },
        surface: "chat_message",
        options: { rawText: "raw app payload" },
      },
      { providers: appProviders(loadedView(McpAppView)).providers },
    );
    const app = host.querySelector("mcp-app-view");
    expect(app).not.toBeNull();
    await choose(host, "Show raw details");
    expect(host.querySelector("pre")?.textContent).toBe("raw app payload");
    await choose(host, "Hide raw details");
    expect(host.querySelector("pre")).toBeNull();
    expect(host.querySelector("mcp-app-view")).toBe(app);
  });

  it("does not run an MCP app in the details of a tool", () => {
    const { host } = mountView(
      ToolPreview,
      {
        preview: { ...canvasPreview, viewId: "cv_app", mcpApp: { viewId: "cv_app" } },
        surface: "chat_tool",
        options: { sessionKey: SESSION_KEY },
      },
      { providers: appProviders(loadedView(McpAppView)).providers },
    );
    expect(host.querySelector("mcp-app-view, .chat-tool-card__preview")).toBeNull();
  });

  it("opens and closes the raw details from the menu of the widget", async () => {
    const { host } = mountView(AssistantViewPreview, {
      preview: documentPreview("cv_raw"),
      surface: "chat_message",
      options: { rawText: "raw payload" },
    });
    expect(host.textContent).not.toContain("raw payload");
    await choose(host, "Show raw details");
    expect(host.querySelector("pre")?.textContent).toBe("raw payload");
    await choose(host, "Hide raw details");
    expect(host.querySelector("pre")).toBeNull();
  });

  it("keeps its actions while the code of a canvas widget loads", async () => {
    const { gateway } = createApplicationGateway();
    const { host } = mountWidgetCard(
      documentPreview("cv_loading", { viewId: "cv_loading" }),
      { rawText: "Synthetic details" },
      withContext({ gateway }),
    );
    const actions = actionButton(host);
    expect(actions?.disabled).toBe(false);
    await waitFor(() => expect(host.querySelector("openclaw-canvas-widget-view")).not.toBeNull());
    expect(actionButton(host)).toBe(actions);
  });

  it.each([
    ["strict", "scripts", false],
    ["trusted", undefined, true],
    ["trusted", "strict", false],
  ] as const)(
    "applies %s policy to preview sandbox %s",
    async (embedSandboxMode, sandbox, scripted) => {
      const { provider, snapshot } = boardProvider();
      snapshot.set({ widgets: [{ name: "canvas-cv_clock" }] });
      const gateway = connectedGateway();
      const { host } = mountWidgetCard(
        documentPreview("cv_clock", { title: "Clock", viewId: "cv_clock", sandbox }),
        { embedSandboxMode, boardProvider: provider },
        withContext({ gateway }),
      );
      await settle();
      expect(host.querySelector("openclaw-canvas-widget-view") !== null).toBe(sandbox !== "strict");
      expect(pinButton(host) !== null).toBe(scripted);
      expect(host.querySelector('[aria-pressed="false"]') !== null).toBe(scripted);
      if (sandbox === "strict") {
        expect(host.querySelector("iframe")?.getAttribute("sandbox")).toBe("");
      } else {
        expect(host.querySelector("iframe")).toBeNull();
      }
    },
  );

  it("releases placement observation while a retained widget is hidden", () => {
    const observers: ResizeObserverStub[] = [];
    class ResizeObserverStub implements ResizeObserver {
      private readonly targets = new Set<Element>();
      observe = vi.fn((target: Element) => {
        this.targets.add(target);
      });
      unobserve = vi.fn((target: Element) => {
        this.targets.delete(target);
      });
      disconnect = vi.fn(() => {
        this.targets.clear();
      });
      constructor(private readonly callback: ResizeObserverCallback) {
        observers.push(this);
      }
      deliver() {
        this.callback(
          [...this.targets].map((target) => ({
            target,
            contentRect: new DOMRectReadOnly(),
            borderBoxSize: [],
            contentBoxSize: [],
            devicePixelContentBoxSize: [],
          })),
          this,
        );
      }
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    const frames: FrameRequestCallback[] = [];
    // Angular asks for frames too.
    const drawFrame = () => frames.splice(0).forEach((frame) => frame(0));
    vi.spyOn(globalThis, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(globalThis, "cancelAnimationFrame").mockImplementation(() => {});
    const presented = signal(true);

    @Component({
      selector: "app-test-thread",
      imports: [ToolPreview],
      template: `
        <div class="chat-thread">
          <app-tool-preview [preview]="preview" surface="chat_message" [options]="options()" />
        </div>
      `,
      providers: [{ provide: TranscriptRowContext, useValue: { presented, key: signal("row") } }],
      changeDetection: ChangeDetectionStrategy.OnPush,
    })
    class Thread {
      readonly options = input<WidgetCardOptions>();
      readonly row = inject(TranscriptRowContext);
      readonly preview = { ...canvasPreview, url: "about:blank", sandbox: "strict" as const };
    }
    const { host, set } = mountView(Thread, { options: { rawText: "Widget details" } });
    expect(observers).toHaveLength(1);
    expect(observers[0]?.observe).toHaveBeenCalledTimes(2);
    const frame = host.querySelector("iframe");
    const thread = host.querySelector<HTMLElement>(".chat-thread")!;
    const preview = host.querySelector<HTMLElement>(".chat-tool-card__preview")!;
    vi.spyOn(thread, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
    Object.defineProperty(thread, "clientWidth", { value: 100 });
    const geometry = vi
      .spyOn(preview, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(0, 0, 90, 100));
    observers[0]?.deliver();
    expect(preview.hasAttribute("data-widget-actions-above")).toBe(false);
    drawFrame();
    expect(preview.hasAttribute("data-widget-actions-above")).toBe(true);

    set({ options: { rawText: "Updated widget details" } });
    expect(observers).toHaveLength(1);
    expect(observers[0]?.disconnect).not.toHaveBeenCalled();

    geometry.mockReturnValue(new DOMRect(0, 0, 50, 100));
    observers[0]?.deliver();
    presented.set(false);
    flush();
    drawFrame();
    expect(preview.hasAttribute("data-widget-actions-above")).toBe(true);
    expect(observers[0]?.disconnect).toHaveBeenCalledOnce();
    expect(host.querySelector("iframe")).toBe(frame);

    presented.set(true);
    flush();
    observers[1]?.deliver();
    drawFrame();
    expect(observers).toHaveLength(2);
    expect(preview.hasAttribute("data-widget-actions-above")).toBe(false);
    expect(host.querySelector("iframe")).toBe(frame);
  });
});

describe("Gateway canvas documents behind a remote-access loader", () => {
  const entryUrl = "/__openclaw__/canvas/documents/cv_loader/index.html";
  afterEach(() => {
    document.documentElement.removeAttribute("data-openclaw-id-enabled");
    document.documentElement.removeAttribute("data-openclaw-control-ui-base-path");
  });

  function behindLoader(read: () => Response) {
    document.documentElement.setAttribute("data-openclaw-id-enabled", "true");
    document.documentElement.setAttribute("data-openclaw-control-ui-base-path", "");
    vi.stubGlobal("__openclawTransport", { createWebSocket: () => undefined });
    const fetch = vi.fn(async () => read());
    vi.stubGlobal("fetch", fetch);
    return { fetch, providers: withContext({ gateway: connectedGateway() }) };
  }
  const html = (body: string) =>
    new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });

  it.each(["scripts", "strict"] as const)(
    "reads the %s document through the page instead of an uncarried sandboxed frame",
    async (sandbox) => {
      const downloads = recordDownloads();
      const blobs: Blob[] = [];
      vi.stubGlobal(
        "URL",
        Object.assign(URL, {
          createObjectURL: (blob: Blob) => {
            blobs.push(blob);
            return "blob:widget";
          },
          revokeObjectURL: () => undefined,
        }),
      );
      const toasts = vi.spyOn(ToastService.prototype, "show").mockReturnValue(true);
      const { fetch, providers } = behindLoader(() => html("<h1>Hosted canvas</h1>"));
      const { host } = mountWidgetCard(
        documentPreview("cv_loader", { preferredHeight: 260, sandbox }),
        undefined,
        providers,
      );
      await waitFor(() => expect(host.querySelector("openclaw-chat-html-preview")).not.toBeNull());
      expect(fetch).toHaveBeenCalledExactlyOnceWith(
        entryUrl,
        expect.objectContaining({ credentials: "same-origin" }),
      );
      expect(host.querySelector(`iframe[src="${entryUrl}"]`)).toBeNull();
      expect(host.querySelector<HTMLElement>(".chat-tool-card__loader-frame")?.style.height).toBe(
        "260px",
      );
      await choose(host, "Download as image");
      await waitFor(() => expect(downloads.map(({ name }) => name)).toEqual(["widget.html"]));
      expect(await blobs[0]?.text()).toBe("<h1>Hosted canvas</h1>");
      await waitFor(() => expect(toasts).toHaveBeenCalledOnce());
    },
  );

  it("retries a Gateway canvas document whose first read failed", async () => {
    let online = false;
    const { fetch, providers } = behindLoader(() =>
      online ? html("<h1>Back online</h1>") : new Response("offline", { status: 503 }),
    );
    const { host } = mountWidgetCard(documentPreview("cv_loader"), undefined, providers);
    const retry = () => host.querySelector<HTMLButtonElement>(".chat-html-preview__error button");
    await waitFor(() => expect(retry()).not.toBeNull());
    expect(host.textContent).toContain("Preview unavailable");
    const failedReads = fetch.mock.calls.length;
    online = true;
    retry()!.click();
    await waitFor(() => expect(host.querySelector("openclaw-chat-html-preview")).not.toBeNull());
    expect(fetch.mock.calls.length - failedReads).toBe(1);
  });
});
