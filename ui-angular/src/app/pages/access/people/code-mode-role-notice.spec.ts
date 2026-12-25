import { quickjsExecutorPatch } from "@ui/pages/access/code-mode-switch.ts";
import type { GuestCodeModeAgent, Role } from "@ui/pages/access/types.ts";
import { describe, expect, it, vi } from "vitest";
import { role } from "../testing/access-fixtures";
import { createHost, mountAccess, text } from "../testing/access-harness";
import { CodeModeRoleNotice } from "./code-mode-role-notice";
import type { QuickjsSwitch } from "./people.state";

/** Port of code-mode-role-notice.test.tsx in ui/src/pages/access. */

const guest = (agents?: GuestCodeModeAgent[]): Role =>
  role("guest", {
    sessions: "invited",
    maxInvitedAccess: "send",
    ...(agents ? { codeMode: agents.length ? { ready: false, agents } : { ready: true } } : {}),
  });

const open = (roles: Role[], switchToQuickjs?: QuickjsSwitch) =>
  mountAccess(
    CodeModeRoleNotice,
    createHost(() => undefined),
    { roles, switchToQuickjs },
  );

describe("CodeModeRoleNotice", () => {
  it("explains by agent name why guests cannot use Code Mode, and turns it on after a question", async () => {
    const saves: Array<(result: Awaited<ReturnType<QuickjsSwitch>>) => void> = [];
    const change = vi.fn<QuickjsSwitch>(() => new Promise((resolve) => saves.push(resolve)));
    const page = await open([guest([{ agentId: "main", reason: "node_executor" }])], change);
    const notice = () => page.find(".ocid-access__notice-box");
    expect(text(notice()!.querySelector("strong"))).toBe(
      "Guests can't use Code Mode with Main yet",
    );
    expect(text(notice())).toContain(
      "Main runs code directly on this computer, so guests can't use Code Mode. Switch Main to the sandboxed runner to let them.",
    );
    page.press("Turn on for guests…");
    await page.settled();
    const dialog = page.dialog()!;
    expect(text(dialog)).toContain("Let guests use Code Mode?");
    expect(text(dialog)).toContain(
      "Main will run code in a sandbox (QuickJS) instead of directly on this computer. Your replies work the same way. Takes effect from the next reply.",
    );
    const details = dialog.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(text(details)).toBe(
      "Show config changeagents.entries.main.tools.codeMode.executor → quickjs",
    );

    page.press("Turn on");
    await page.settled();
    expect(change).toHaveBeenCalledExactlyOnceWith(["main"]);
    expect(page.button("Turning on…")?.getAttribute("aria-busy")).toBe("true");
    const dismissal = new CustomEvent("modal-cancel", { cancelable: true });
    dialog.dispatchEvent(dismissal);
    expect(dismissal.defaultPrevented).toBe(true);
    saves.shift()!({ saved: false, error: "Config changed since it was loaded." });
    await page.settled();
    expect(text(dialog.querySelector("[role=alert]"))).toBe("Config changed since it was loaded.");

    page.press("Turn on");
    await page.settled();
    saves.shift()!({ saved: true });
    await page.settled();
    expect(page.dialog()).toBeNull();
    await page.set("roles", [guest([])]);
    expect(notice()).toBeNull();
  });

  it("offers no second try when the sandboxed runner turns out to be missing", async () => {
    const change = vi.fn<QuickjsSwitch>(async () => ({
      saved: false,
      error: "The sandboxed runner isn't available on this Gateway, so nothing changed.",
      unavailable: true,
    }));
    const page = await open([guest([{ agentId: "main", reason: "node_executor" }])], change);
    page.press("Turn on for guests…");
    await page.settled();
    page.press("Turn on");
    await page.settled();
    expect(text(page.find("[role=alert]"))).toBe(
      "The sandboxed runner isn't available on this Gateway, so nothing changed.",
    );
    expect(page.button("Turn on")?.disabled).toBe(true);
  });

  it("shows the message of a failed change", async () => {
    const page = await open([guest([{ agentId: "main", reason: "node_executor" }])], async () => {
      throw new Error("Disk full");
    });
    page.press("Turn on for guests…");
    await page.settled();
    page.press("Turn on");
    await page.settled();
    expect(text(page.find("[role=alert]"))).toBe("Disk full");
    expect(page.button("Turn on")?.disabled).toBe(false);
  });

  it("names several agents in a natural list, without raw ids", async () => {
    const page = await open(
      [
        guest([
          { agentId: "main", reason: "node_executor" },
          { agentId: "ops", reason: "node_executor" },
        ]),
      ],
      vi.fn<QuickjsSwitch>(),
    );
    expect(page.text()).toContain("Guests can't use Code Mode with Main and Ops yet");
    expect(page.text()).toContain(
      "Main and Ops run code directly on this computer, so guests can't use Code Mode. Switch them to the sandboxed runner to let guests use it.",
    );
    page.press("Turn on for guests…");
    await page.settled();
    expect(text(page.dialog())).toContain(
      "Main and Ops will run code in a sandbox (QuickJS) instead of directly on this computer.",
    );
  });

  it("shows the notice without an action to those who cannot write the config", async () => {
    const page = await open([guest([{ agentId: "main", reason: "node_executor" }]), guest()]);
    expect(page.text()).toContain("Guests can't use Code Mode with Main yet");
    expect(page.all("button, cds-button")).toEqual([]);
  });

  it.each<GuestCodeModeAgent>([
    { agentId: "main", reason: "node_executor", quickjsUnavailable: "QuickJS plugin disabled." },
    { agentId: "main", reason: "quickjs_unavailable", detail: "QuickJS plugin disabled." },
  ])("keeps the reason of a missing runner under Details ($reason)", async (agent) => {
    const page = await open([guest([agent])], vi.fn<QuickjsSwitch>());
    expect(page.text()).toContain(
      "The sandboxed runner isn't available on this Gateway, so guests can't use Code Mode here.",
    );
    const details = page.find<HTMLDetailsElement>("details")!;
    expect(details.open).toBe(false);
    expect(text(details)).toBe("DetailsQuickJS plugin disabled.");
    expect(page.text()).not.toContain("Switch Main to the sandboxed runner");
    expect(page.all("button, cds-button")).toEqual([]);
  });
});

it.each([
  [undefined, { executor: "quickjs" }],
  [{ timeoutMs: 5000, executor: "node" }, { executor: "quickjs" }],
  [true, { enabled: true, executor: "quickjs" }],
  [false, { enabled: false, executor: "quickjs" }],
  ["auto", { enabled: "auto", executor: "quickjs" }],
])("keeps agent Code Mode activation %j when switching to QuickJS", (codeMode, expected) => {
  expect(
    quickjsExecutorPatch({ agents: { entries: { main: { tools: { codeMode } }, research: {} } } }, [
      "main",
      "research",
    ]),
  ).toEqual({
    agents: {
      entries: {
        main: { tools: { codeMode: expected } },
        research: { tools: { codeMode: { executor: "quickjs" } } },
      },
    },
  });
});

it("patches authored agent keys and refuses agents the config no longer has", () => {
  expect(
    quickjsExecutorPatch({ agents: { entries: { OPS: { tools: { codeMode: true } } } } }, ["ops"]),
  ).toEqual({
    agents: { entries: { OPS: { tools: { codeMode: { enabled: true, executor: "quickjs" } } } } },
  });
  expect(quickjsExecutorPatch({}, ["main"])).toEqual({
    agents: { entries: { main: { tools: { codeMode: { executor: "quickjs" } } } } },
  });
  expect(quickjsExecutorPatch({ agents: { entries: { main: {} } } }, ["retired"])).toBeUndefined();
  expect(quickjsExecutorPatch({ agents: { list: [{ id: "main" }] } }, ["main"])).toBeUndefined();
});
