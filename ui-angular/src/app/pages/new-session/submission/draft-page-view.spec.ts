import { TestBed } from "@angular/core/testing";
import { createNewSessionRouteData as routeData } from "@ui/pages/new-session/location.test-support.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDraftPageContext,
  mountDraftPage,
  type DraftPageContextOptions,
} from "./testing/draft-page-harness";

afterEach(() => vi.restoreAllMocks());

const open = async (
  data?: Parameters<typeof mountDraftPage>[1],
  options?: DraftPageContextOptions,
) => {
  const { context, request } = await createDraftPageContext(options);
  const page = mountDraftPage(context, data);
  await page.settle();
  return { ...page, context, request };
};
type Page = Awaited<ReturnType<typeof open>>;

/** What the owner computes itself is tested in ui/src. */
function pretend<
  Target extends object,
  Name extends {
    [Key in keyof Target]: Target[Key] extends (...args: never) => unknown ? never : Key;
  }[keyof Target] &
    string,
>(page: Page, target: Target, name: Name, value: Target[Name]) {
  Object.defineProperty(target, name, { configurable: true, get: () => value });
  page.owner().changed();
}

describe("problems of the draft", () => {
  it("asks for another worktree name, unless its picker shows that already", async () => {
    const page = await open();
    expect(page.view.problems()).toEqual([]);
    const { place, browser } = page.owner();
    pretend(page, place, "worktree", true);
    pretend(page, place, "worktreeName", "not valid!");
    expect(page.view.problems().map(({ id }) => id)).toEqual(["worktree-name"]);
    pretend(page, place, "checkoutVisible", true);
    browser.popoverCallbacks("checkout").onPopoverShow();
    expect(page.view.problems()).toEqual([]);
  });

  it("explains why the outcome of a creation is unknown, and forgets the pending one", async () => {
    const page = await open();
    const { submission } = page.owner();
    submission.markPendingPlacementUnavailable("gateway-changed");
    const [first] = page.view.problems();
    expect(first).toMatchObject({ id: "outcome-unknown" });
    expect(first?.reset).toBeUndefined();
    submission.markPendingPlacementUnavailable("placement-interrupted");
    expect(page.view.problems()[0]?.message).not.toBe(first?.message);
    submission.pendingPlacement.sessionKey = "agent:main:pending";
    page.owner().changed();
    const clear = vi
      .spyOn(submission, "clearPendingPlacementRecovery")
      .mockImplementation(() => undefined);
    page.view.problems()[0]!.reset!();
    expect(clear).toHaveBeenCalledOnce();
    submission.pendingPlacement.sessionKey = "";
  });

  it("removes tool choices that a terminal program cannot follow", async () => {
    const page = await open({ ...routeData(), catalogId: "claude" });
    const { capabilities } = page.owner().submission;
    pretend(page, capabilities, "toolOverrides", {
      skillsAllow: [],
    } as unknown as typeof capabilities.toolOverrides);
    const [problem] = page.view.problems();
    expect(problem?.id).toBe("terminal-tools");
    const reset = vi.spyOn(capabilities, "setToolOverrides").mockImplementation(() => undefined);
    problem!.reset!();
    expect(reset).toHaveBeenCalledWith(null);
  });
});

describe("state of the creation", () => {
  it("names a session that is ready, and what went wrong with it", async () => {
    const page = await open();
    const { submission } = page.owner();
    expect(page.view.completion()).toBeUndefined();
    const completed = { key: "agent:main:done", error: null } as unknown as NonNullable<
      typeof submission.completedSubmission
    >;
    pretend(page, submission, "completedSubmission", completed);
    expect(page.view.completion()).toMatchObject({ disabled: false, label: expect.any(String) });
    const created = page.view.completion()!.label;
    vi.mocked(page.context.placementStartup.get).mockReturnValue({
      error: "The worker stopped",
    } as unknown as ReturnType<typeof page.context.placementStartup.get>);
    page.owner().changed();
    expect(page.view.completion()?.label).toBe("The worker stopped");
    expect(created).not.toBe("The worker stopped");
    const openSession = vi
      .spyOn(submission, "openSubmittedSession")
      .mockResolvedValue(undefined as never);
    page.view.completion()!.open();
    expect(openSession).toHaveBeenCalledOnce();
  });

  it("shows why the creation failed without the credentials in it", async () => {
    const page = await open();
    const { submission } = page.owner();
    expect(page.view.error()).toBeNull();
    submission.setError("Clone failed: OPENAI_API_KEY=sk-1234567890abcdef");
    expect(page.view.error()).toBe("Clone failed: OPENAI_API_KEY=sk-123...cdef");
    submission.clearError();
    expect(page.view.error()).toBeNull();
  });

  it("says that it reconnects", async () => {
    const page = await open();
    expect(page.view.statusLabel()).toBeUndefined();
    page.context.publishGatewaySnapshot({
      ...page.context.gateway.snapshot,
      phase: "reconnecting",
    } as typeof page.context.gateway.snapshot);
    await page.settle();
    expect(page.view.statusLabel()).toEqual(expect.any(String));
  });
});

describe("controls of the draft", () => {
  it("offers the permission modes of the agent", async () => {
    const page = await open(routeData(), {
      agents: [{ id: "main", name: "Assistant", defaultPermissionMode: "ask" }],
      scopes: ["operator.admin"],
    });
    expect(page.view.permission()).toMatchObject({
      mode: undefined,
      defaultMode: "ask",
      canSelectFull: true,
      disabled: false,
      disabledReason: undefined,
    });
    page.view.permission()!.select("full");
    expect(page.view.permission()?.mode).toBe("full");
    page.view.permission()!.select(null);
    expect(page.view.permission()?.mode).toBeUndefined();
    pretend(page, page.owner().submission, "submitting", true);
    expect(page.view.permission()).toMatchObject({
      disabled: true,
      disabledReason: expect.any(String),
    });
  });

  it("has no permission modes for a terminal program, and none above the own access", async () => {
    const page = await open({ ...routeData(), catalogId: "claude" });
    expect(page.view.permission()).toBeNull();
    const other = await openAgainWithoutAdmin(page);
    expect(other.view.permission()?.canSelectFull).toBe(false);
  });

  async function openAgainWithoutAdmin(page: Page) {
    page.destroy();
    TestBed.resetTestingModule();
    return await open(routeData(), { scopes: ["operator.read", "operator.write"] });
  }

  it("lets the user choose between several agents only", async () => {
    const page = await open();
    const select = page.view.agentSelect();
    expect(select).toMatchObject({ agentId: "main", disabled: false });
    expect(select?.agents.map(({ id }) => id)).toEqual(["main", "research"]);
    select!.identityTargetsRef(() => ["research"]);
    expect(page.owner().readAgentIdentityTargets()).toEqual(["research"]);
    select!.onSelect("research");
    await page.settle();
    expect(page.view.agentSelect()?.agentId).toBe("research");
    page.destroy();
    TestBed.resetTestingModule();
    const single = await open(routeData(), { agents: [{ id: "main", name: "Assistant" }] });
    expect(single.view.agentSelect()).toBeNull();
  });

  it("gives the places the present draft", async () => {
    const page = await open();
    const { context, gateway, place } = page.owner();
    expect(page.view.placeOptions()).toMatchObject({
      context,
      gateway,
      place,
      submitting: false,
      pendingPlacement: false,
    });
    page.element.querySelector<HTMLButtonElement>(".other")!.focus();
    page.view.placeOptions().onFocusComposer();
    expect(document.activeElement).toBe(page.textarea());
    page.view.placeOptions().onNavigate("devices");
    expect(context?.navigate).toHaveBeenCalledWith("devices", undefined);
  });

  it("hides the reason at the start button while the checkout picker shows it", async () => {
    const page = await open();
    expect(page.view.composerOptions().hideStartTooltip).toBe(false);
    const { place, browser, submission } = page.owner();
    pretend(page, place, "checkoutVisible", true);
    vi.spyOn(submission, "submitBlock").mockReturnValue({
      gate: "worktree-name",
    } as ReturnType<typeof submission.submitBlock>);
    browser.popoverCallbacks("checkout").onPopoverShow();
    expect(page.view.composerOptions().hideStartTooltip).toBe(true);
  });
});

describe("terminal program or group of the address", () => {
  it("names the program, and stays busy through coalesced retries", async () => {
    const page = await open({ ...routeData(), catalogId: "claude" });
    expect(page.view.catalogBar()).toMatchObject({
      runtime: { label: "claude" },
      unavailable: true,
      retrying: false,
    });
    const first = Promise.withResolvers<void>();
    const second = Promise.withResolvers<void>();
    const revalidate = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    Object.assign(page.context, { revalidate });
    page.view.catalogBar().retry();
    expect(page.view.catalogBar().retrying).toBe(true);
    page.view.catalogBar().retry();
    expect(revalidate).toHaveBeenCalledOnce();
    first.resolve();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(revalidate).toHaveBeenCalledTimes(2);
    });
    expect(page.view.catalogBar().retrying).toBe(true);

    const title = page.view.catalogBar().runtime?.title;
    page.data.set({
      ...routeData(),
      catalogId: "claude",
      catalogLabel: "Claude Code",
      startTerminal: true,
    });
    await page.settle();
    second.reject(new Error("Unavailable"));
    await vi.waitFor(() => {
      TestBed.tick();
      expect(page.view.catalogBar().retrying).toBe(false);
    });
    expect(page.view.catalogBar()).toMatchObject({
      runtime: { label: "Claude Code" },
      unavailable: false,
    });
    expect(page.view.catalogBar().runtime?.title).not.toBe(title);
    expect(page.view.welcomeHint()).toEqual(expect.any(String));
  });

  it("offers to look for a missing group again", async () => {
    const page = await open({ ...routeData(), group: "Client", groupStatus: "missing" });
    expect(page.view.catalogBar()).toMatchObject({ runtime: null, unavailable: true });
    page.data.set({ ...routeData(), group: "Client", groupStatus: "resolved" });
    await page.settle();
    expect(page.view.catalogBar().unavailable).toBe(false);
  });
});

it("uses its own header where the one of the shell is not there", async () => {
  const page = await open();
  expect([page.view.chatHeader(), page.view.mobileComposer()]).toEqual([false, false]);
  vi.stubGlobal("matchMedia", (media: string) => createMediaQueryList(media, true));
  window.dispatchEvent(new Event("resize"));
  expect([page.view.chatHeader(), page.view.mobileComposer()]).toEqual([true, true]);
  page.destroy();
  vi.stubGlobal("matchMedia", (media: string) => createMediaQueryList(media, false));
  window.dispatchEvent(new Event("resize"));
  expect(page.view.chatHeader()).toBe(true);
});

it("shows a follow-up composer while a message is sent or still has text", async () => {
  const page = await open();
  const { submission } = page.owner();
  expect(page.view.creationComposer()).toBeUndefined();
  const composer = { hasInput: false } as unknown as NonNullable<
    typeof submission.creationComposer
  >;
  pretend(page, submission, "creationComposer", composer);
  expect(page.view.creationComposer()).toBeUndefined();
  Object.assign(composer, { hasInput: true });
  page.owner().changed();
  expect(page.view.creationComposer()).toBe(composer);
});
