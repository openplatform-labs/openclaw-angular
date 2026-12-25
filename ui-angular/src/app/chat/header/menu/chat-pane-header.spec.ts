import { signal } from "@angular/core";
import { SHELL_NAV_DRAWER_TOGGLE_EVENT } from "@ui/components/command-palette-contract.ts";
import { personActivityRouting } from "@ui/components/person-activity-link.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { SessionMenu } from "../../../pages/chat/session-features/session-menu";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  headerRow,
  headerSharing,
  mobileHostDouble,
  mountHeader,
} from "./testing/header-fixture";

prepareJsdomForPopovers();

const MENU = ".chat-header-session-menu__trigger";

const actor = {
  type: "human",
  id: "profile-ada",
  label: "Ada",
  identity: { type: "profile", id: "profile-ada" },
} as const;

/** A menu without a session, as it is before the sessions are loaded. */
const emptyMenu = (patch: Partial<SessionMenu> = {}): SessionMenu => ({
  model: signal(null),
  viewOptions: signal([]),
  preferencesBrowserOnly: signal(false),
  owners: signal(undefined),
  opened: vi.fn(),
  run: vi.fn(),
  ...patch,
});

const placed = (patch: object = {}) =>
  headerRow({
    placement: {
      state: "active",
      generation: 1,
      createdAtMs: 1,
      updatedAtMs: 1,
      stateChangedAtMs: 1,
      environmentId: "worker-1",
      activeOwnerEpoch: 1,
      workerBundleHash: "bundle",
      workspaceBaseManifestRef: "base",
      remoteWorkspaceDir: "/workspace",
      ...patch,
    },
  });

describe("the frame", () => {
  it("has the toggle of the sidebar only when it replaces the header of the shell", async () => {
    const onDrawer = vi.fn<(event: Event) => void>();
    window.addEventListener(SHELL_NAV_DRAWER_TOGGLE_EVENT, onDrawer);
    onTestFinished(() => window.removeEventListener(SHELL_NAV_DRAWER_TOGGLE_EVENT, onDrawer));
    const header = await mountHeader({ mergedChrome: true, catalog: true, session: undefined });
    const drawer = header.need<HTMLButtonElement>('[aria-label="Expand sidebar"]');
    drawer.click();
    expect(onDrawer).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ detail: { trigger: drawer } }),
    );
    await header.update({ mergedChrome: false });
    expect(header.query(".chat-pane__nav-toggle")).toBeNull();
  });

  it.each(["openclaw", null])(
    "shows the project beside the state of the connection: %s",
    async (workspaceLabel) => {
      const onRetry = vi.fn();
      const header = await mountHeader({ mergedChrome: true, workspaceLabel });
      const title = header.need(".chat-pane__session-title");
      const workspace = header.query(".chat-pane__workspace-chip");
      const drawer = header.need(".chat-pane__nav-toggle");
      await header.update({ gatewayStatus: { kind: "offline", queuedCount: 2, onRetry } });
      const line = header.need(".mobile-connection-status");
      expect(line.textContent?.replaceAll(/\s+/gu, " ").trim()).toContain(
        "Disconnected · 2 queued",
      );
      expect(line.querySelector('[role="status"]')).toBeNull();
      expect(header.query(".chat-pane__workspace-chip")).toBe(workspace);
      expect(header.query(".chat-pane__session-title")).toBe(title);
      expect(drawer.dataset["connectionStatus"]).toBe("offline");
      line.querySelector("button")?.click();
      expect(onRetry).toHaveBeenCalledOnce();
      await header.update({ gatewayStatus: { kind: "connected" } });
      expect(header.query(".mobile-connection-status")).toBeNull();
      expect(drawer.dataset["connectionStatus"]).toBe("connected");
      if (!workspaceLabel) {
        expect(header.query(".chat-pane__crumb-sep")).toBeNull();
      }
    },
  );

  it("keeps its element from desktop to phone and back, and hides from others when parked", async () => {
    const host = mobileHostDouble();
    const header = await mountHeader({
      detailsControl: { mobileHost: host() },
    });
    const root = header.need(".chat-pane__header");
    expect(root.getAttribute("role")).toBe("group");
    expect(root.getAttribute("aria-label")).toBe("Session title");
    await header.update({ mergedChrome: true });
    expect(header.query(".agent-chat__header--mobile")).toBe(root);
    expect(root.classList.contains("chat-pane__header")).toBe(false);
    expect(header.query(".mobile-header__navigation")).not.toBeNull();
    expect(root.inert || root.hasAttribute("inert")).toBe(false);
    await header.update({ presented: false });
    expect(root.hasAttribute("inert")).toBe(true);
    await header.update({ presented: true, mergedChrome: false });
    expect(header.query(".chat-pane__header")).toBe(root);
    expect(header.fixture.componentInstance.element()).toBe(root);
  });

  it("is named after the agent and puts it in the middle, but still edits the title", async () => {
    const agent = { id: "writer", name: "Writer" };
    const header = await mountHeader({ agent, mergedChrome: true });
    const root = header.need(".chat-pane__header--agent");
    expect(root.getAttribute("aria-label")).toBe("Writer");
    expect(header.query(".chat-pane__crumbs")).toBeNull();
    header.need<HTMLButtonElement>(".chat-pane__agent-identity").click();
    expect(header.props.onOpenAgentSettings).toHaveBeenCalledExactlyOnceWith("writer");
    await header.update({ editing: true });
    expect(header.query(".chat-pane__session-title-input")).not.toBeNull();
    await header.update({ editing: false, mergedChrome: false });
    expect(header.query(".chat-pane__header-agent")).toBeNull();
    expect(header.query(".chat-pane__crumbs")).not.toBeNull();
  });
});

describe("actions of the pane", () => {
  it("splits and closes the pane from the menu", async () => {
    const onClosePane = vi.fn();
    const onOpenSplitView = vi.fn();
    const header = await mountHeader({ onClosePane, onOpenSplitView });
    const close = header.need<HTMLButtonElement>(".chat-pane__close");
    expect(header.query(".chat-pane__layout-menu")).toBeNull();
    await header.select(MENU, "quick:open-split-view");
    expect(onOpenSplitView).toHaveBeenCalledExactlyOnceWith();
    await header.select(MENU, "submenu:view");
    await header.select(MENU, "layout:close-pane");
    expect(onClosePane).toHaveBeenCalledExactlyOnceWith("pane-1");
    await header.update({ actionsDisabled: true });
    expect(close.disabled).toBe(true);
    close.click();
    expect(onClosePane).toHaveBeenCalledOnce();
    // Without a session the menu would only hold what cannot be used now.
    expect(header.query(MENU)).toBeNull();
    await header.update({ actionsDisabled: false, onClosePane: undefined });
    expect(header.query(".chat-pane__close")).toBeNull();
    expect(header.row(await header.openMenu(MENU), "submenu:view")).toBeNull();
    await header.update({ onOpenSplitView: undefined });
    expect(header.query(MENU)).toBeNull();
  });

  it("opens and closes the panels, and shows whether they are open", async () => {
    const onToggleSidePanel = vi.fn();
    const header = await mountHeader({
      onToggleSidePanel,
      sidebarLayout: { columns: [], open: false },
    });
    const toggle = header.need<HTMLButtonElement>(".chat-pane__panels-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    expect(onToggleSidePanel).toHaveBeenCalledOnce();
    await header.update({ sidebarLayout: openSlot({ columns: [] }, "detail") });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await header.update({ externalPanelsToggle: true });
    expect(header.query(".chat-pane__panels-toggle")).toBeNull();
    await header.update({ externalPanelsToggle: false, mergedChrome: true });
    expect(header.query(".chat-pane__panels-toggle")).toBeNull();
    await header.update({ mergedChrome: false, catalog: true, session: undefined });
    header.need<HTMLButtonElement>(".chat-pane__panels-toggle").click();
    expect(onToggleSidePanel).toHaveBeenCalledTimes(2);
  });

  it("offers the panels with their shortcuts in a narrow window", async () => {
    const onActivate = vi.fn();
    const action = (label: string) => ({
      id: "terminal",
      label,
      icon: "terminal" as const,
      shortcut: KEYBOARD_SHORTCUT_COMBOS.terminalPanel,
      onActivate,
    });
    const header = await mountHeader({
      narrow: true,
      mergedChrome: true,
      panelMenuActions: [action("Terminal")],
    });
    const panel = await header.openMenu(".chat-pane__layout-trigger");
    const row = header.row(panel, "terminal");
    expect(row?.querySelector("kbd")).not.toBeNull();
    await header.update({ panelMenuActions: [action("Open terminal")] });
    expect(header.row(panel, "terminal")).toBe(row);
    expect(row?.textContent).toContain("Open terminal");
    row?.click();
    await header.settle();
    expect(onActivate).toHaveBeenCalledOnce();
  });

  it("shows or hides the conversation while something else is in its place", async () => {
    const onToggleConversation = vi.fn();
    const header = await mountHeader({ onToggleConversation, conversationVisible: true });
    const toggle = header.need<HTMLButtonElement>(".chat-pane__chat-toggle");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    toggle.click();
    expect(onToggleConversation).toHaveBeenCalledOnce();
    await header.update({ onToggleConversation: undefined });
    expect(header.query(".chat-pane__chat-toggle")).toBeNull();
  });

  it("stops the subagent that the pane shows", async () => {
    const onAbort = vi.fn();
    const header = await mountHeader({ runAction: { target: "run-1", onAbort } });
    header.need<HTMLButtonElement>(".chat-subagent-detail__stop").click();
    expect(onAbort).toHaveBeenCalledOnce();
  });
});

describe("facts about the session", () => {
  it("keeps the menu beside the state of the connection, which can be retried", async () => {
    const onRetry = vi.fn();
    const header = await mountHeader({ onOpenSplitView: vi.fn() });
    await header.update({ gatewayStatus: { kind: "offline", onRetry } });
    expect(header.query(MENU)).not.toBeNull();
    expect(header.text(".chat-pane__connection-state")).toContain("Disconnected");
    expect(header.query('.chat-pane__connection [role="status"]')).toBeNull();
    header.need<HTMLButtonElement>(".chat-pane__connection-retry").click();
    expect(onRetry).toHaveBeenCalledOnce();
    await header.update({ gatewayStatus: { kind: "restoring", onRetry } });
    expect(header.text(".chat-pane__connection-state")).toContain("Restoring");
    expect(header.query(".chat-pane__connection-retry")).toBeNull();
    await header.update({ gatewayStatus: { kind: null, onRetry } });
    expect(header.query(".chat-pane__connection")).toBeNull();
  });

  it("counts the running subagents, in a line of their own when it is narrow", async () => {
    const header = await mountHeader({ runningSubagentCount: 2 });
    expect(header.text(".chat-pane__actions .chat-pane__subagents-running")).toContain(
      "Subagents · 2 running",
    );
    await header.update({ narrow: true });
    expect(header.query(".chat-pane__actions .chat-pane__subagents-running")).toBeNull();
    expect(header.query(".chat-pane__header--stacked-status")).not.toBeNull();
    expect(header.text(".chat-pane__subagents-running")).toContain("Subagents · 2 running");
    await header.update({ detailsControl: {} });
    expect(header.query(".chat-pane__subagents-running")).toBeNull();
    await header.update({ detailsControl: undefined, runningSubagentCount: 0 });
    expect(header.query(".chat-pane__subagents-running")).toBeNull();
    expect(header.query(".chat-pane__header--stacked-status")).toBeNull();
  });

  it("keeps the menu of the computer open while the session changes", async () => {
    const onPlacementMove = vi.fn();
    const onPlacementReclaim = vi.fn();
    const session = placed();
    const header = await mountHeader({
      placementControl: { session, onPlacementMove, onPlacementReclaim },
    });
    const trigger = ".chat-pane__placement-control button";
    expect(header.text(".chat-pane__placement-chip")).toBe("Cloud device");
    await header.select(trigger, "move");
    expect(onPlacementMove).toHaveBeenCalledOnce();
    await header.select(trigger, "reclaim");
    expect(onPlacementReclaim).toHaveBeenCalledOnce();
    const panel = await header.openMenu(trigger);
    const nextMove = vi.fn();
    await header.update({
      title: "Updated session",
      placementControl: { session, onPlacementMove: nextMove },
    });
    expect(panel.isConnected && panel.matches(":popover-open")).toBe(true);
    header.row(panel, "move")?.click();
    await header.settle();
    expect(onPlacementMove).toHaveBeenCalledOnce();
    expect(nextMove).toHaveBeenCalledOnce();
    await header.update({ detailsControl: { nativePresentation: "desktop" } });
    expect(header.query(".chat-pane__placement-control")).toBeNull();
  });

  it("shows on a phone that the session is public", async () => {
    const host = mobileHostDouble();
    const publicSharing = headerSharing({
      state: {
        loading: false,
        result: {
          sessionKey: "agent:main:test",
          members: [],
          identities: [],
          role: "owner",
          allowedVisibilities: ["shared", "read-only", "suggest", "draft"],
          publicShare: { token: "synthetic-share", createdAt: 1 },
        },
      },
    });
    const header = await mountHeader({
      narrow: true,
      mergedChrome: true,
      detailsControl: { mobileHost: host() },
      publicAccessIndicator: publicSharing,
    });
    const indicator = header.need(".chat-pane__public-share-indicator");
    expect(indicator.getAttribute("aria-label")).toBe(
      "Public — anyone can read without signing in.",
    );
    expect(indicator.querySelector("svg")).not.toBeNull();
    expect(indicator.textContent?.trim()).toBe("");
  });

  it("names the owner and the others, unless a sharing control does", async () => {
    const session = headerRow({
      createdActor: actor,
      owner: { actor },
      participants: [
        { identity: { type: "profile", id: "profile-bob" }, label: "Bob" },
        { identity: { type: "agent", id: "research" }, label: "Research" },
      ],
      participantCount: 2,
    });
    const header = await mountHeader({ showOwnerChip: true, session });
    const chip = header.need(".session-owner-chip--header");
    expect(chip.getAttribute("aria-label")).toBe("Created by Ada");
    const avatars = () =>
      [
        ...header.element.querySelectorAll(
          "openclaw-viewer-facepile.chat-pane__participants .viewer-avatar",
        ),
      ].map((avatar) => avatar.getAttribute("aria-label"));
    expect(avatars()).toEqual(["Bob", "Research"]);
    await header.update({ sharingControl: headerSharing() });
    expect(header.query("openclaw-session-owner-chip")).toBeNull();
    expect(header.query(".chat-pane__actions .chat-pane__sharing-trigger")).not.toBeNull();
    await header.update({ sharingControl: undefined, detailsControl: {} });
    expect(header.query("openclaw-session-owner-chip")).toBeNull();
    expect(avatars()).toEqual([]);
  });

  it.each([true, false])("links people only with an activity page (%s)", async (routed) => {
    const session = headerRow({
      owner: { actor: { ...actor, id: "mira", identity: { type: "profile", id: "mira" } } },
      participants: [{ identity: { type: "profile", id: "riley" }, label: "Riley" }],
    });
    const header = await mountHeader({
      showOwnerChip: true,
      session,
      personActivity: routed
        ? personActivityRouting({ basePath: "", navigate: vi.fn() })
        : undefined,
    });
    const links = [
      ...header.element.querySelectorAll<HTMLAnchorElement>("a.person-activity-avatar-link"),
    ].map((link) => link.getAttribute("href"));
    expect(links).toEqual(routed ? ["/activity/mira", "/activity/riley"] : []);
  });

  it("marks a private session at the end, with how long it lasts", async () => {
    const header = await mountHeader({ session: headerRow({ incognito: true }) });
    const indicator = header.need<HTMLButtonElement>("button.chat-pane__incognito");
    expect(indicator.closest(".chat-pane__actions")).not.toBeNull();
    expect(header.query(".chat-pane__header-leading .chat-pane__incognito")).toBeNull();
    expect(indicator.getAttribute("aria-label")).toBe("Incognito");
    expect(indicator.textContent?.trim()).toBe("");
    await header.update({ session: headerRow() });
    expect(header.query(".chat-pane__incognito")).toBeNull();
    await header.update({
      session: headerRow({ key: "agent:main:dashboard:incognito-private" }),
    });
    expect(header.query(".chat-pane__incognito")).not.toBeNull();
  });

  it("warns that the computer of the session is offline, with its name", async () => {
    const readMachineName = vi.fn(async () => "Build device");
    const session = placed({
      runner: { kind: "device", deviceId: "device-1", status: "offline" },
    });
    const header = await mountHeader({ session, readMachineName });
    await vi.waitFor(async () => {
      await header.settle();
      expect(header.text(".chat-pane__device-offline")).toContain("Build device");
    });
    expect(header.need(".chat-pane__device-offline").getAttribute("role")).toBe("status");
    await header.update({ gatewayStatus: { kind: "offline" } });
    expect(header.query(".chat-pane__device-offline")).toBeNull();
  });
});

describe("the title", () => {
  it.each([
    ["Enter", false, 0, "commit"],
    ["Escape", false, 0, "cancel"],
    ["Enter", true, 0, null],
    ["Enter", false, 229, null],
    ["Enter", false, 0, "blocked"],
  ] as const)(
    "handles %s with isComposing=%s and keyCode=%i: %s",
    async (key, isComposing, keyCode, action) => {
      const header = await mountHeader({
        editing: true,
        actionsDisabled: true,
        renameValue: "Renaming",
        renameDisabledReason: action === "blocked" ? "Session access was revoked" : undefined,
      });
      const input = header.need<HTMLInputElement>(".chat-pane__session-title-input");
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key,
        isComposing,
        keyCode,
      });
      input.dispatchEvent(event);
      if (key === "Enter" && action !== null) {
        input.dispatchEvent(new FocusEvent("blur"));
      }
      expect(event.defaultPrevented).toBe(action !== null);
      expect(header.props.onCommitRename).toHaveBeenCalledTimes(action === "commit" ? 2 : 0);
      expect(header.props.onCancelRename).toHaveBeenCalledTimes(action === "cancel" ? 1 : 0);
    },
  );

  it.each(["keyup", "timeout"])(
    "does not take the Enter that ends a composition in Safari for a commit, until %s",
    async (release) => {
      const header = await mountHeader({ editing: true, renameValue: "日本語" });
      const input = header.need<HTMLInputElement>(".chat-pane__session-title-input");
      input.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      const end = new CompositionEvent("compositionend", { bubbles: true, data: "日本語" });
      input.dispatchEvent(end);
      for (const offset of [1, 100]) {
        const enter = new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          key: "Enter",
          keyCode: 13,
        });
        Object.defineProperty(enter, "timeStamp", {
          value: end.timeStamp + (release === "timeout" ? offset : 1),
        });
        if (offset === 100 && release === "keyup") {
          input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter" }));
        }
        input.dispatchEvent(enter);
        expect(enter.defaultPrevented).toBe(offset === 100);
        expect(header.props.onCommitRename).toHaveBeenCalledTimes(offset === 100 ? 1 : 0);
        expect(input.value).toBe("日本語");
      }
    },
  );

  it.each([
    { catalog: true, session: undefined },
    { renameDisabledReason: "Operator write access is required." },
  ])("cannot be changed in a catalog or without permission: %j", async (options) => {
    const header = await mountHeader(options);
    expect(header.query(".chat-pane__session-title-button")).toBeNull();
    const title = header.need(".chat-pane__session-title");
    expect(title.textContent).toContain("Session title");
    expect(title.title).toBe(options.renameDisabledReason ?? "Session title");
    if (options.catalog) {
      expect(header.query(".chat-pane__workspace-chip")).toBeNull();
    }
  });

  it.each([false, true])(
    "copies the path and the branch before it shows the folder (merged: %s)",
    async (mergedChrome) => {
      const header = await mountHeader({ mergedChrome, narrow: mergedChrome });
      const trigger = ".chat-pane__workspace-chip";
      const values = async () =>
        [...(await header.openMenu(trigger)).querySelectorAll<HTMLElement>('[role="menuitem"]')].map(
          (item) => item.dataset["value"],
        );
      expect(await values()).toEqual(["copy-path", "copy-branch", "reveal"]);
      for (const action of ["copy-path", "copy-branch", "reveal"] as const) {
        await header.select(trigger, action);
        expect(header.props.onMenuAction).toHaveBeenLastCalledWith(action);
        if (action !== "reveal") {
          await header.update({ copiedAction: action });
          expect(header.text(trigger)).toContain("Copied");
          await header.update({ copiedAction: null });
        }
      }
      await header.update({ canReveal: false, branch: null });
      expect(await values()).toEqual(["copy-path"]);
    },
  );
});

it("keeps speech bubbles within reach before the session is known", async () => {
  const toggle = vi.fn();
  const header = await mountHeader({
    session: undefined,
    sessionMenu: emptyMenu({
      viewOptions: signal([
        {
          id: "speech-bubbles",
          label: "Speech bubbles",
          checked: false,
          disabledReason: undefined,
          toggle,
        },
      ]),
    }),
  });
  await header.select(MENU, "submenu:view");
  const panel = await header.openMenu(MENU);
  const row = header.row(panel, "view:speech-bubbles");
  expect(row?.getAttribute("aria-checked")).toBe("false");
  row?.click();
  await header.settle();
  expect(toggle).toHaveBeenCalledOnce();
  expect(panel.matches(":popover-open")).toBe(true);
});
