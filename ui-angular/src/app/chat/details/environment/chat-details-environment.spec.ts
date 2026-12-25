import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createActiveSessionPlacement } from "@ui/test-helpers/session-placement.ts";
import { beforeEach, expect, it, vi } from "vitest";
import type { ChatPanePlacementProps } from "../../header/menu/machine-presentation";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import {
  detailsProps,
  provideDetailsContext,
  stubAnimations,
} from "../shell/testing/details-fixture";
import { screen } from "../shell/testing/screen";
import { ChatDetailsEnvironment } from "./chat-details-environment";
import { ChatDetailsEnvironmentMobile } from "./chat-details-environment-mobile";

/** Port of the tests of the environment in ui/src/pages/chat/components/chat-details-session.test.ts. */
beforeEach(() => {
  provideDetailsContext();
  stubAnimations();
});

const KEY = "agent:main:details";
const buttons = (host: HTMLElement) => [...host.querySelectorAll<HTMLButtonElement>("button")];
const buttonWith = (host: HTMLElement, text: string) =>
  buttons(host).find((button) => button.textContent?.includes(text));

it.each([
  "/home/private-user/.openclaw/workspace/",
  "C:\\Users\\private-user\\.openclaw\\workspace\\",
])("names an unlabelled workspace on a phone without its private parent path: %s", (root) => {
  const openProject = vi.fn();
  const { host } = mountView(ChatDetailsEnvironmentMobile, {
    details: { selectedSession: undefined, detailsWorkspace: { root, label: null } },
    presented: true,
    onOpenProject: openProject,
  });
  const [project] = buttons(host);
  expect(project?.textContent?.trim()).toBe("workspace");
  expect(host.textContent).not.toContain(root);
  expect(host.textContent).not.toContain("private-user");
  for (const metadata of host.querySelectorAll("[title], [aria-label]")) {
    expect(metadata.getAttribute("title") ?? "").not.toContain("private-user");
    expect(metadata.getAttribute("aria-label") ?? "").not.toContain("private-user");
  }
  project?.click();
  expect(openProject).toHaveBeenCalledOnce();
});

it("demands mobile changes only while presented and retires native navigation callbacks when hidden", () => {
  const request = vi.fn();
  const openMachine = vi.fn();
  const openChanges = vi.fn();
  const detailsWorkspace = { root: "/workspace/project", label: null, branch: "feature/details" };
  const session: GatewaySessionRow = { key: KEY, kind: "direct", execNode: "Gateway machine" };
  const view = mountView(ChatDetailsEnvironmentMobile, {
    details: { selectedSession: session, detailsWorkspace },
    presented: true,
    onRequestUncommitted: request,
    onOpenMachine: openMachine,
    onOpenUncommitted: openChanges,
    uncommitted: {
      sessionKey: KEY,
      baseRef: "HEAD",
      branch: "feature/details",
      files: [{ path: "example.ts", status: "modified", additions: 3, deletions: 1 }],
      additions: 3,
      deletions: 1,
    },
  });
  expect(request).toHaveBeenCalledOnce();
  expect(view.host.textContent).not.toContain("Gateway machine");
  view.set({
    details: {
      selectedSession: {
        key: KEY,
        kind: "direct",
        placement: createActiveSessionPlacement({
          runner: { kind: "device", status: "available" },
        }),
      },
      detailsWorkspace,
    },
  });
  const machine = buttonWith(view.host, "worker:device")!;
  const changes = buttonWith(view.host, "Changes")!;
  expect(changes.textContent).toContain("+3");
  expect(changes.textContent).toContain("−1");
  machine.click();
  changes.click();
  expect(openMachine).toHaveBeenCalledOnce();
  expect(openChanges).toHaveBeenCalledOnce();
  view.set({ presented: false });
  machine.click();
  changes.click();
  expect(request).toHaveBeenCalledOnce();
  expect(openMachine).toHaveBeenCalledOnce();
  expect(openChanges).toHaveBeenCalledOnce();
  view.set({ presented: true });
  expect(request).toHaveBeenCalledTimes(2);
});

it("honors live mobile machine placement overrides without replacing the selected worktree", () => {
  const selectedSession: GatewaySessionRow = {
    key: KEY,
    kind: "direct",
    placement: createActiveSessionPlacement(),
    worktree: { id: "details", branch: "feature/details", repoRoot: "/workspace/project" },
  };
  const view = mountView(ChatDetailsEnvironmentMobile, {
    details: { selectedSession },
    presented: true,
    onOpenMachine: vi.fn(),
    placement: undefined,
  });
  const place = (placement: ChatPanePlacementProps | undefined) => view.set({ placement });
  const found = screen(view.host);
  expect(found.button("worker:device")).toBeTruthy();
  place({
    session: {
      key: selectedSession.key,
      kind: "direct",
      placement: createActiveSessionPlacement({ environmentId: "worker:studio" }),
    },
  });
  expect(found.button("worker:studio")).toBeTruthy();
  place({ session: undefined, machineName: "Studio" });
  expect(found.query("button")).toBeNull();
  expect(found.texts("Worktree")).toBe(1);
  place(undefined);
  expect(found.button("worker:device")).toBeTruthy();
});

it.each([false, true])(
  "shows only textual Changes facts without binary metadata (mobile=%s)",
  async (mobile) => {
    const open = vi.fn();
    const view = mountView(mobile ? ChatDetailsEnvironmentMobile : ChatDetailsEnvironment, {
      details: detailsProps({ selectedSession: undefined }),
      presented: true,
      uncommitted: undefined,
      onOpenUncommitted: open,
    });
    const row = () => buttonWith(view.host, "Changes");
    const result: SessionsDiffResult = {
      sessionKey: KEY,
      additions: 0,
      deletions: 0,
      files: [],
    };
    const binary = {
      path: "image.png",
      status: "modified" as const,
      additions: 0,
      deletions: 0,
      binary: true,
    };
    const text = { path: "app.ts", status: "modified" as const, additions: 3, deletions: 1 };
    expect(row()).toBeUndefined();
    for (const uncommitted of [
      result,
      { ...result, files: [binary] },
      { ...result, files: [binary], truncated: true },
    ]) {
      view.set({ uncommitted });
      expect(row()).toBeUndefined();
      expect(
        view.host.querySelector("[data-details-group=environment], .chat-environment-mobile"),
      ).toBeNull();
    }
    for (const uncommitted of [
      { ...result, additions: 3, files: [{ ...text, deletions: 0 }] },
      { ...result, deletions: 1, files: [{ ...text, additions: 0 }] },
      { ...result, additions: 3, deletions: 1, files: [text, binary], truncated: true },
    ]) {
      view.set({ uncommitted });
      await waitFor(() => expect(row()).toBeDefined());
      expect(row()?.querySelector('[aria-label="Binary file"]')).toBeNull();
      expect(row()?.textContent).not.toContain("…");
      row()?.click();
    }
    expect(open).toHaveBeenCalledTimes(3);
    view.set({
      uncommitted: {
        ...result,
        additions: 3,
        files: [text],
        unavailableReason: "unknown_session",
      },
    });
    expect(row()).toBeUndefined();
  },
);

it("reloads missing branchless facts even when Environment was collapsed", async () => {
  const result: SessionsDiffResult = { sessionKey: KEY, additions: 1, deletions: 0, files: [] };
  const stop = vi.fn();
  const retain = vi.fn(() => stop);
  const view = mountView(ChatDetailsEnvironment, {
    details: detailsProps({ selectedSession: undefined }),
    presented: true,
    expanded: false,
    uncommitted: result,
    onRequestUncommitted: retain,
  });
  const section = () => view.host.querySelector('[data-details-group="environment"]');
  expect(retain).not.toHaveBeenCalled();
  view.set({ uncommitted: undefined });
  await waitFor(() => expect(retain).toHaveBeenCalledOnce());
  expect(section()).toBeNull();
  view.set({ uncommitted: result });
  await waitFor(() => expect(stop).toHaveBeenCalledOnce());
  flush();
  expect(section()).not.toBeNull();
});
