import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { COMMAND_PALETTE_OPEN_EVENT } from "@ui/components/command-palette-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { registerSessionSplitHost } from "@ui/lib/sessions/session-split-host.ts";
import { sessionRow } from "../../../pages/chat/live-events/testing/live-chat-fixture";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountPaneHeader } from "./testing/pane-fixture";

prepareJsdomForPopovers();
prepareJsdomForCarbon();
afterEach(() => vi.unstubAllGlobals());

const TASK = { key: "agent:main:task", label: "Task", sharingRole: "owner" } as const;

describe("the header of a pane", () => {
  it("tells the pane where it is, and takes it back", async () => {
    const pane = await mountPaneHeader();
    const root = pane.need(".chat-pane__header");
    expect(pane.headerElement.current).toBe(root);
    expect(root.getAttribute("aria-label")).toBe("Task");
    pane.fixture.destroy();
    expect(pane.headerElement.current).toBeUndefined();
  });

  it("holds a place for a name that the Gateway is still working on", async () => {
    const key = "agent:main:dashboard:release";
    const row = sessionRow({ key, derivedTitle: "Compare the notes", titlePending: true });
    const pane = await mountPaneHeader({ sessionKey: key, rows: [row] });
    const title = pane.need(".chat-pane__session-title-text");
    expect(title.querySelector(".session-title-placeholder")).not.toBeNull();
    expect(title.textContent.trim()).toBe("");
  });

  it("renames the session through its features", async () => {
    const pane = await mountPaneHeader();
    await pane.click(".chat-pane__session-title-button");
    const input = pane.need<HTMLInputElement>(".chat-pane__session-title-input");
    expect(input.value).toBe("Task");
    input.value = "Better name";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await pane.refresh();
    expect(pane.pane.features.actions.renameValue()).toBe("Better name");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await pane.refresh();
    expect(pane.query(".chat-pane__session-title-input")).toBeNull();
    expect(pane.need(".chat-pane__session-title").textContent).toContain("Task");
  });

  it("has the session menu of the pane, and the versions only while they are shown", async () => {
    const pane = await mountPaneHeader();
    const load = vi.spyOn(pane.pane.features.menu, "opened");
    const panel = await pane.menu();
    expect(load).toHaveBeenCalled();
    expect(pane.values(panel)).toEqual(
      expect.arrayContaining(["rename", "toggle-pin", "toggle-archived"]),
    );
    await pane.choose("toggle-pin");
    expect(pane.run).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "toggle-pin" }),
      expect.objectContaining({ key: TASK.key }),
    );
    expect(panel.matches(":popover-open")).toBe(false);
  });

  it("opens its menu for the native apps", async () => {
    const pane = await mountPaneHeader();
    const element = pane.need("openclaw-chat-header-session-menu") as HTMLElement & {
      openMenu(): boolean;
      readTrigger(): HTMLElement | undefined;
    };
    expect(element.openMenu()).toBe(true);
    await pane.refresh();
    expect(element.readTrigger()?.getAttribute("aria-expanded")).toBe("true");
  });

  it("splits and closes this pane from the menu", async () => {
    const window = document.createElement("div");
    document.body.append(window);
    onTestFinished(() => window.remove());
    onTestFinished(registerSessionSplitHost(window, () => true));
    const onOpenSplitView = vi.fn();
    const pane = await mountPaneHeader({ viewport: { onOpenSplitView } });
    await pane.choose("submenu:open-in");
    await pane.choose("split-right");
    expect(pane.split.onSplitRight).toHaveBeenCalledExactlyOnceWith("pane");
    await pane.choose("submenu:open-in");
    await pane.choose("split-below");
    expect(pane.split.onSplitDown).toHaveBeenCalledExactlyOnceWith("pane");
    expect(pane.run).not.toHaveBeenCalled();
    await pane.choose("quick:open-split-view");
    expect(onOpenSplitView).toHaveBeenCalledExactlyOnceWith();
    pane.inputs.onClosePane.set(pane.split.onClosePane);
    await pane.refresh();
    await pane.click(".chat-pane__close");
    expect(pane.split.onClosePane).toHaveBeenCalledExactlyOnceWith("pane");
  });

  it("changes how the conversation looks without closing the menu", async () => {
    const pane = await mountPaneHeader();
    const panel = await pane.menu();
    await pane.choose("submenu:view");
    const row = () => document.querySelector('[data-value="view:reasoning"]');
    const before = row()?.getAttribute("aria-checked");
    await pane.choose("view:reasoning");
    expect(row()?.getAttribute("aria-checked")).toBe(before === "true" ? "false" : "true");
    expect(panel.matches(":popover-open")).toBe(true);
  });

  it("shows the command that goes on in a terminal until the dialog is closed", async () => {
    onTestFinished(installDialogPolyfill());
    const pane = await mountPaneHeader();
    const command = vi.spyOn(pane.pane.features.actions, "closeContinueInTerminal");
    await pane.pane.features.actions.run({ kind: "continue-in-terminal" }, sessionRow({ ...TASK }));
    await vi.waitFor(async () => {
      await pane.refresh();
      expect(document.querySelector("app-continue-in-terminal-dialog")).not.toBeNull();
    });
    const dialog = document.querySelector("app-continue-in-terminal-dialog")!;
    const shown = dialog.querySelector("code")?.textContent ?? "";
    expect(shown).toMatch(/^openclaw resume --handoff [\w-]+$/u);
    const code = shown.split(" ").at(-1)!.replaceAll("-", "+").replaceAll("_", "/");
    expect(JSON.parse(atob(code))).toMatchObject({ sessionKey: TASK.key });
    dialog.querySelector<HTMLElement>("cds-button")?.click();
    expect(command).toHaveBeenCalledOnce();
    await pane.refresh();
    expect(document.querySelector("app-continue-in-terminal-dialog")).toBeNull();
  });
});

describe("the phone layout", () => {
  it("copies from the menu and closes all of it", async () => {
    const pane = await mountPaneHeader({ phone: true });
    const panel = await pane.menu();
    expect(pane.values(panel)).not.toContain("copy-session-link");
    expect(pane.values(panel)).not.toContain("open-command-palette");
    await pane.choose("mobile-copy");
    await pane.click('[data-value="copy-session-id"]', document);
    expect(pane.run).toHaveBeenCalledExactlyOnceWith(
      { kind: "copy-session-id" },
      expect.anything(),
    );
    expect(panel.matches(":popover-open")).toBe(false);
    expect(pane.sheet().navigate).not.toHaveBeenCalled();
  });

  it.each([
    ["alp", "Alpha"],
    ["M\u00fcnchen", "Mu\u0308nchen"],
    ["Mu\u0308nchen", "M\u00fcnchen"],
  ])("finds the group %s without moving the focus", async (query, group) => {
    const pane = await mountPaneHeader({
      phone: true,
      rows: [
        sessionRow({ ...TASK, category: "Zebra" }),
        ...[group, "Zebra", "Zzz 1", "Zzz 2"].map((category, index) =>
          sessionRow({ key: `agent:main:other-${index}`, label: `Other ${index}`, category }),
        ),
      ],
    });
    await pane.choose("compact:open-group");
    expect(pane.need(".sheet").dataset["page"]).toBe("session-group");
    expect(pane.need(".chat-header-session-menu__trigger").getAttribute("aria-expanded")).toBe(
      "false",
    );
    const labels = () =>
      [...pane.element.querySelectorAll(".session-actions-page__group button")].map((button) =>
        button.textContent?.trim(),
      );
    expect(labels().slice(0, 2)).toEqual([group, "Zebra"]);
    expect(pane.query(".sheet input[type=search]")).toBeNull();
    await pane.click(".sheet-actions .chat-mobile-host__circle");
    const search = pane.need<HTMLInputElement>(".sheet input[type=search]");
    expect(document.activeElement).not.toBe(search);
    search.value = query;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await pane.refresh();
    expect(labels()).not.toContain("Zebra");
    pane.pageButton(group).click();
    await pane.refresh();
    expect(pane.run).toHaveBeenCalledExactlyOnceWith(
      { kind: "move-to-group", category: group },
      expect.anything(),
    );
    expect(pane.query(".sheet")).toBeNull();
  });

  it.each([false, true])("offers speech bubbles under Advanced: %s", async (enabled) => {
    const pane = await mountPaneHeader({ phone: true });
    pane.pane.config.current.chatBubblesEnabled = enabled;
    pane.pane.config.publish();
    await pane.refresh();
    await pane.choose("mobile-advanced");
    const conversation = () =>
      [...pane.need(".sheet-page section").querySelectorAll("button")].map((button) => [
        button.textContent?.trim(),
        button.getAttribute("aria-pressed"),
      ]);
    const labels = conversation().map(([label]) => label);
    expect(labels).toEqual([
      "Reasoning",
      "Tool calls",
      "Keep commentary",
      ...(enabled ? ["Speech bubbles"] : []),
    ]);
    if (enabled) {
      pane.pageButton("Speech bubbles").click();
      await pane.refresh();
      expect(pane.pane.core.host.settings.chatBubbleSessionKeys).toEqual([TASK.key]);
      expect(conversation().at(-1)).toEqual(["Speech bubbles", "true"]);
      expect(pane.query(".sheet")).not.toBeNull();
    }
  });

  it("closes the sheet before it closes the pane", async () => {
    const pane = await mountPaneHeader({ phone: true });
    const order: string[] = [];
    pane.inputs.onClosePane.set((paneId) => order.push(`close ${paneId}`));
    await pane.refresh();
    await pane.choose("mobile-advanced");
    vi.mocked(pane.sheet().close).mockImplementation(() => {
      order.push("sheet");
      pane.sheet.update((host) => ({ ...host, open: false }));
    });
    pane.pageButton("Close pane").click();
    await pane.refresh();
    expect(order).toEqual(["sheet", "close pane"]);
    pane.inputs.onClosePane.set(undefined);
    await pane.refresh();
    await pane.choose("mobile-advanced");
    expect(pane.need(".sheet-page").textContent).not.toContain("Close pane");
  });

  it.each(["keyboard", "pointer"] as const)(
    "moves the focus into the colours only for the keyboard: %s",
    async (entry) => {
      const pane = await mountPaneHeader({ phone: true });
      await pane.choose("mobile-advanced");
      const appearance = pane.pageButton("Icon & color");
      appearance.focus();
      appearance.dispatchEvent(
        new MouseEvent("click", { bubbles: true, detail: entry === "pointer" ? 1 : 0 }),
      );
      await pane.refresh();
      const color = pane.need('[aria-label="No color"]');
      expect(document.activeElement === color).toBe(entry === "keyboard");
      const newer = document.body.appendChild(document.createElement("button"));
      onTestFinished(() => newer.remove());
      newer.focus();
      const page = pane.sheet().destination;
      pane.sheet().back();
      await pane.refresh();
      expect(pane.pageButton("Icon & color")).toBeDefined();
      pane.sheet().navigate(page);
      await pane.refresh();
      expect(document.activeElement).toBe(newer);
    },
  );

  it("opens the panels, or offers them in the menu without room for a button", async () => {
    const pane = await mountPaneHeader({ phone: true });
    await pane.click(".mobile-header__capsule [aria-label=Panels]");
    expect(pane.sheet().reveal).toHaveBeenCalledOnce();
    expect(
      pane.need(".mobile-header__capsule [aria-label=Panels]").getAttribute("aria-expanded"),
    ).toBe("true");
    expect(pane.query(".mobile-header__dashboard")).toBeNull();
  });

  it("offers nothing about the session while the gateway is away", async () => {
    const pane = await mountPaneHeader({ phone: true });
    expect(pane.values(await pane.menu())).toContain("rename");
    pane.pane.disconnect();
    pane.setViewport({ gatewayStatus: { kind: "offline", onRetry: vi.fn() } });
    await pane.refresh();
    expect(pane.values(await pane.menu())).not.toContain("rename");
    expect(pane.need(".mobile-header__notice").textContent).toContain("Disconnected");
  });
});

describe("the people of a phone session", () => {
  const people = (...names: string[]) => ({
    presence: ["self", ...names].map((id) => ({
      instanceId: `instance-${id}`,
      user: { id, name: id, identity: { type: "profile" as const, id } },
      watchedSessions: [TASK.key],
      ts: 1,
    })),
  });

  it("opens their page, then the sharing and the kinds of access", async () => {
    const pane = await mountPaneHeader({
      phone: true,
      methods: [
        "sessions.patch",
        "session.visibility.set",
        "session.members.listEvidence",
        "session.members.add",
        "session.members.remove",
      ],
      handlers: {
        "session.members.listEvidence": () => ({
          sessionKey: TASK.key,
          members: [],
          identities: [],
          role: "owner",
          allowedVisibilities: ["shared", "read-only", "suggest", "draft"],
        }),
      },
      rows: [sessionRow({ ...TASK, visibility: "shared" })],
      presence: people("mira", "riley"),
    });
    await pane.click(".people-grid");
    expect(pane.sheet().toggleExpanded).toHaveBeenCalledOnce();
    expect(pane.need(".sheet").dataset["page"]).toBe("people");
    expect(pane.need(".people-grid").getAttribute("aria-expanded")).toBe("true");
    expect(pane.need(".people-page").id).toBe("pane-mobile-people");
    await pane.click(".people-sharing");
    expect(pane.need(".sheet").dataset["page"]).toBe("sharing");
    await vi.waitFor(async () => {
      await pane.refresh();
      expect(pane.query(".chat-sharing-mobile__mode")).not.toBeNull();
    });
    const instance = pane.need("app-mobile-sharing-page");
    await pane.click(".chat-sharing-mobile__mode");
    expect(pane.need(".sheet").dataset["page"]).toBe("sharing-access");
    expect(pane.query("app-mobile-sharing-page")).toBe(instance);
    pane.sheet().back();
    await pane.refresh();
    expect(pane.need(".sheet").dataset["page"]).toBe("sharing");
    pane.sheet().back();
    await pane.refresh();
    expect(pane.need(".sheet").dataset["page"]).toBe("people");
  });
});

describe("the computer of a phone session", () => {
  const placement = {
    state: "active",
    generation: 1,
    createdAtMs: 1,
    updatedAtMs: 1,
    stateChangedAtMs: 1,
    environmentId: "worker:one",
    activeOwnerEpoch: 1,
    workerBundleHash: "a".repeat(64),
    workspaceBaseManifestRef: "manifest",
    remoteWorkspaceDir: "/workspace",
  } as const;
  const setup = () => mountPaneHeader({ phone: true, rows: [sessionRow({ ...TASK, placement })] });
  const choice = { status: "loading" } as never;

  it("moves it on a page of its own and goes back when that is done", async () => {
    const pane = await setup();
    await pane.choose("quick:header-machine");
    expect(pane.need(".sheet").dataset["page"]).toBe("machine");
    await pane.click(".machine-move");
    const [, mode, present] = vi.mocked(pane.core.placement.change).mock.calls[0]!;
    expect(mode).toBe("move");
    const cancel = vi.fn();
    const close = present?.({ title: "Move session", choice, cancel });
    await pane.refresh();
    expect(pane.need(".sheet").dataset["page"]).toBe("machine-move");
    expect(pane.need(".sheet h2").textContent).toBe("Move session");
    close?.();
    await pane.refresh();
    expect(pane.need(".sheet").dataset["page"]).toBe("machine");
    expect(cancel).not.toHaveBeenCalled();
    await pane.click(".machine-stop");
    expect(pane.core.placement.change).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: TASK.key }),
      "reclaim",
      undefined,
      undefined,
    );
  });

  it.each(["left", "closed", "destroyed"] as const)(
    "takes a page that was %s for a no",
    async (end) => {
      const pane = await setup();
      await pane.choose("quick:header-machine");
      await pane.click(".machine-move");
      const present = vi.mocked(pane.core.placement.change).mock.calls[0]![2];
      const cancel = vi.fn();
      present?.({ title: "Move session", choice, cancel });
      await pane.refresh();
      expect(cancel).not.toHaveBeenCalled();
      if (end === "left") {
        pane.sheet().back();
      } else if (end === "closed") {
        pane.sheet().close();
      } else {
        pane.fixture.destroy();
      }
      if (end !== "destroyed") {
        await pane.refresh();
      }
      expect(cancel).toHaveBeenCalledOnce();
    },
  );
});

it("opens the command palette from the menu of a narrow desktop pane", async () => {
  const opened = vi.fn();
  window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, opened);
  onTestFinished(() => window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, opened));
  const pane = await mountPaneHeader({ viewport: { narrow: true, mergedChrome: true } });
  await pane.choose("open-command-palette");
  expect(opened).toHaveBeenCalledOnce();
});
