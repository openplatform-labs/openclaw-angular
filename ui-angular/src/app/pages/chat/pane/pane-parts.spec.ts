import { computed } from "@angular/core";
import { loadSettings } from "@ui/app/settings.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { closeSlot, openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { message } from "../live-events/testing/live-chat-fixture";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import { memoryStorage, SEND_METHODS } from "../send-engine/testing/chat-send-host";
import { loadTalkChimes } from "./substitutes/chimes";
import {
  createPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  type OpenedPane,
  type PaneApplication,
} from "./testing/pane-state-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  resetChatThreadState();
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

const loaded = async ({ pane }: OpenedPane) => {
  await vi.waitFor(() => expect(pane.run.load().phase).toBe("committed"));
  await vi.waitFor(() => expect(pane.composer.restored()).toBe(true));
};
const open = async (app: PaneApplication) => {
  const opened = app.openPane();
  await loaded(opened);
  opened.dispatched.length = 0;
  return opened;
};
const slots = ({ host }: OpenedPane) =>
  host.sidebarLayout.columns.flatMap((column) => column.panels.map((panel) => panel.slot));

describe("models", () => {
  const ALLOWED = [...SESSION_METHODS, ...SEND_METHODS, "chat.history", "sessions.patch"];
  const readOnly = () =>
    createPaneApplication({ snapshot: { hello: gatewayHello(ALLOWED, ["operator.read"]) } });
  const patched = (params: Record<string, unknown>) => ({
    ok: true,
    path: "(multiple)",
    key: SESSION_KEY,
    entry: { sessionId: SESSION_ID, updatedAt: 2, ...params },
  });

  it("saves the setting of the session and shows the saved one", async () => {
    const app = createPaneApplication();
    const opened = await open(app);
    app.handlers["sessions.patch"] = ({ thinkingLevel }) => patched({ thinkingLevel });
    await expect(
      opened.pane.models.switchSetting({ kind: "thinkingLevel", value: "high" }),
    ).resolves.toBe(true);
    expect(app.calls("sessions.patch").map(({ params }) => params)).toEqual([
      expect.objectContaining({ key: SESSION_KEY, thinkingLevel: "high" }),
    ]);
    expect(opened.pane.run.errors().lastError).toBeNull();
  });

  it("restores the previous setting when the gateway refuses it", async () => {
    const app = createPaneApplication();
    const { pane } = await open(app);
    app.handlers["sessions.patch"] = () => {
      throw new Error("not for this model");
    };
    await expect(pane.models.switchSetting({ kind: "thinkingLevel", value: "high" })).resolves.toBe(
      false,
    );
    expect(pane.run.errors().lastError).toContain("not for this model");
    expect(app.sessions.settingsPreview(SESSION_KEY)).toBeUndefined();
  });

  it("switches the model once and tells when it is done", async () => {
    const app = createPaneApplication();
    const { pane } = await open(app);
    const answer = Promise.withResolvers<unknown>();
    app.handlers["sessions.patch"] = () => answer.promise;
    const done = pane.models.switchModel("openai/gpt-5");
    expect(pane.models.switching()).toBe(true);
    await vi.waitFor(() => expect(app.calls("sessions.patch")).toHaveLength(1));
    expect(app.calls("sessions.patch")[0]?.params).toMatchObject({ model: "openai/gpt-5" });
    answer.resolve(patched({ model: "gpt-5", modelProvider: "openai" }));
    await expect(done).resolves.toBe(true);
    expect(pane.models.switching()).toBe(false);
  });

  it("asks nothing of the gateway without the right to change the session", async () => {
    const app = readOnly();
    const { pane } = await open(app);
    await expect(pane.models.switchModel("openai/gpt-5")).resolves.toBe(false);
    await expect(pane.models.switchSetting({ kind: "thinkingLevel", value: "high" })).resolves.toBe(
      false,
    );
    expect(app.calls("sessions.patch")).toEqual([]);
  });

  it("says why the menu is empty and reads the catalog again when it is opened", async () => {
    const app = createPaneApplication({
      handlers: {
        "models.list": () => {
          throw new Error("catalog is offline");
        },
      },
    });
    const { pane } = await open(app);
    const names = computed(() => pane.models.choices().map(({ id }) => id));
    await vi.waitFor(() => expect(pane.models.catalog().status).toBe("error"));
    expect(pane.models.catalogError()).toContain("catalog is offline");
    expect(names()).toEqual([]);

    const models = [{ id: "gpt-5", name: "GPT-5", provider: "openai" }];
    app.handlers["models.list"] = () => ({ models });
    await pane.models.loadCatalog();
    expect(names()).toEqual(["gpt-5"]);
    expect(pane.models.catalog().status).toBe("ready");
    expect(pane.models.catalogError()).toBeNull();

    app.request.mockClear();
    await pane.models.loadCatalog();
    expect(app.calls("models.list")).toEqual([]);
  });
});

describe("activity", () => {
  const RUN_EVENT = "openclaw-chat-run-activity-changed";
  const EDIT_EVENT = "openclaw:queued-edit-retention-change";

  it("announces a run to the page when it starts and when it ends", async () => {
    const app = createPaneApplication();
    const opened = await open(app);
    const { pane, dispatched, element } = opened;
    const seen: unknown[] = [];
    element.addEventListener(RUN_EVENT, () => seen.push(pane.runActivity()?.working));
    expect(pane.runActivity()?.working).toBe(false);

    pane.composer.setDraft("Question");
    await pane.send.submit();
    const run = pane.run.run().chatRunId;
    expect(run).toBeTruthy();
    expect(pane.runActivity()?.working).toBe(true);
    app.chat(run!, "delta", { message: message("assistant", "Hel") });
    app.chat(run!, "final", { message: message("assistant", "Hello") });
    await vi.waitFor(() => expect(pane.runActivity()?.working).toBe(false));
    expect(seen[0]).toBe(true);
    expect(seen.at(-1)).toBe(false);
    expect(dispatched).not.toContain(EDIT_EVENT);
  });

  it("asks the page to keep a pane with an edit of a queued message", async () => {
    const app = createPaneApplication();
    const { pane, dispatched } = await open(app);
    app.disconnect();
    pane.composer.setDraft("Send later");
    await pane.send.submit();
    const id = pane.outbox.queue()[0]?.id;
    dispatched.length = 0;

    pane.host.editQueuedChatMessage(id!);
    expect(pane.holdsQueuedEdit()).toBe(true);
    expect(dispatched).toEqual([EDIT_EVENT]);
    pane.host.cancelQueuedChatMessageEdit();
    expect(pane.holdsQueuedEdit()).toBe(false);
    expect(dispatched).toEqual([EDIT_EVENT, EDIT_EVENT]);
  });
});

describe("tracked fields of the host", () => {
  it("shows changes of the queue and of the session row to a computed", async () => {
    const app = createPaneApplication();
    const { pane, host } = await open(app);
    const queued = computed(() => host.chatQueue.length);
    const label = computed(() => host.sessionsResult?.sessions[0]?.label);
    expect(queued()).toBe(0);
    expect(label()).toBeUndefined();

    app.setRows([sessionRow({ status: "done", label: "Renamed", updatedAt: 9 })]);
    app.emit("sessions.changed", {
      sessionKey: SESSION_KEY,
      session: sessionRow({ status: "done", label: "Renamed", updatedAt: 9 }),
    });
    await vi.waitFor(() => expect(label()).toBe("Renamed"));

    app.disconnect();
    pane.composer.setDraft("Send later");
    await pane.send.submit();
    expect(queued()).toBe(1);
  });
});

describe("side panels", () => {
  it("opens details, stores the layout per session and closes them", async () => {
    const app = createPaneApplication();
    const opened = await open(app);
    const { host } = opened;
    const content = computed(() => host.sidebarContent);
    expect(content()).toBeNull();

    expect(host.handleOpenSidebar({ kind: "markdown", content: "Note" })).toBe("detail");
    expect(slots(opened)).toEqual(["detail"]);
    expect(content()).toMatchObject({ content: "Note" });
    opened.close();

    const again = app.openPane();
    expect(slots(again)).toEqual(["detail"]);
    again.host.handleCloseSidebar("detail");
    expect(slots(again)).toEqual([]);
    expect(slots(app.openPane())).toEqual([]);
  });

  it("does not store a desktop that opened by itself, and keeps it closed once closed", () => {
    const opened = createPaneApplication().openPane();
    const { host } = opened;
    host.updateSidebarLayout(openSlot(host.sidebarLayout, "desktop"), {
      automaticResource: "desktop",
    });
    expect(slots(opened)).toEqual(["desktop"]);
    const stored = Object.values(loadSettings().sidebarSessionLayouts ?? {});
    expect(JSON.stringify(stored)).not.toContain("desktop");

    host.updateSidebarLayout(closeSlot(host.sidebarLayout, "desktop"));
    expect(slots(opened)).toEqual([]);
    expect(host.sidebarLayout.resourceAutoOpenDismissed).toBe(true);
  });

  it("opens a file as a tab of the files panel", () => {
    const opened = createPaneApplication().openPane();
    const slot = opened.host.handleOpenSidebar({
      kind: "file",
      path: "src/a.ts",
      name: "a.ts",
      content: "const a = 1;",
    });
    expect(slot).toBe("workspace");
    expect(slots(opened)).toEqual(["workspace"]);
    expect(opened.host.sidebarContent).toBeNull();
  });
});

describe("lightbox", () => {
  it("shows only the image that was opened last and releases the others", () => {
    const { host } = createPaneApplication().openPane();
    const late = vi.fn();
    const shown = vi.fn();
    const src = "https://example.test/a.png";
    const first = host.beginImageOpen();
    const second = host.beginImageOpen();
    host.handleOpenImage({ src, title: "A", release: shown }, second);
    host.handleOpenImage({ src, title: "Late", release: late }, first);
    expect(host.imageLightbox).toMatchObject({ title: "A" });
    expect(late).toHaveBeenCalledOnce();
    host.handleCloseImage();
    expect(host.imageLightbox).toBeNull();
    expect(shown).toHaveBeenCalledOnce();
  });

  it("refuses an address that could run a script", () => {
    const { host } = createPaneApplication().openPane();
    const release = vi.fn();
    host.handleOpenImage({ src: "javascript:alert(1)", title: "Bad", release });
    expect(host.imageLightbox).toBeNull();
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("Talk", () => {
  it("ends in an error that can be dismissed when the call cannot start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { pane } = await open(createPaneApplication());
    // jsdom has no microphone.
    await pane.talk.toggle();
    await vi.waitFor(() => expect(pane.talk.view().realtimeTalkStatus).toBe("error"));
    expect(pane.talk.view().realtimeTalkDetail).toBeTruthy();
    pane.talk.dismissError();
    expect(pane.talk.view()).toMatchObject({
      realtimeTalkStatus: "idle",
      realtimeTalkDetail: null,
    });
  });

  it("asks for the chimes below the base path and survives a missing file", async () => {
    document.documentElement.setAttribute("data-openclaw-control-ui-base-path", "/ui");
    onTestFinished(() =>
      document.documentElement.removeAttribute("data-openclaw-control-ui-base-path"),
    );
    const fetched = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetched);
    const decode = vi.fn();
    // SAFETY: loading uses only decodeAudioData.
    loadTalkChimes({ decodeAudioData: decode } as unknown as AudioContext);
    expect(fetched.mock.calls.flat()).toEqual([
      "/ui/talk-chimes/chime_wake.flac",
      "/ui/talk-chimes/chime_bye.flac",
      "/ui/talk-chimes/chime_follow.flac",
    ]);
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(3));
    expect(decode).not.toHaveBeenCalled();
  });
});
