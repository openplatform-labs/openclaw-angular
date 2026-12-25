import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { WorktreeRecord } from "@openclaw/gateway-protocol/schema/worktrees";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { ToastService } from "../../../core/toasts/toast.service";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { WorktreesState } from "../state/worktrees-state.service";
import { WorktreesPage } from "../worktrees.page";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

@Component({ imports: [WorktreesPage], template: `<app-worktrees-page routeId="worktrees" />` })
class Host {}

const worktree = (id: string, extra: Partial<WorktreeRecord> = {}): WorktreeRecord => ({
  id,
  name: id,
  repoFingerprint: "0123456789abcdef",
  repoRoot: "/tmp/repo",
  path: `/tmp/repo/.worktrees/${id}`,
  branch: "main",
  baseRef: "main",
  ownerKind: "manual",
  createdAt: 1,
  lastActiveAt: Date.now() - 60_000,
  ...extra,
});

const store = <T>(state: T) => ({ state, subscribe: () => () => undefined });

async function open(
  handlers: Record<string, RequestHandler>,
  { scopes = ["operator.admin"] }: { scopes?: string[] } = {},
) {
  const request = vi.fn<RequestHandler>(async (method, params, options) => {
    const handler = handlers[method];
    return handler ? handler(method, params, options) : {};
  });
  const source = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello([], scopes),
  });
  Object.assign(source.gateway, { subscribeEvents: () => () => undefined });
  const confirm = vi.fn(async () => true);
  const navigate = vi.fn(async () => true);
  const navigateTab = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: APPLICATION_CONTEXT, useValue: { navigate: navigateTab } },
      {
        provide: APPLICATION_RUNTIME,
        useValue: {
          agents: store({
            agentsList: { defaultId: "main", agents: [{ id: "main", workspace: "/work/main" }] },
          }),
          agentSelection: store({ selectedId: "main" }),
          sessions: store({ result: null }),
        },
      },
      { provide: DialogService, useValue: { confirm } },
      { provide: ToastService, useValue: { show: vi.fn() } },
      { provide: NavigationService, useValue: { basePath: "", navigate, location: signal({}) } },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  onTestFinished(() => fixture.destroy());
  document.body.append(fixture.nativeElement);
  const root = fixture.nativeElement as HTMLElement;
  const state = fixture.debugElement.children[0]!.injector.get(WorktreesState);
  const all = <T extends HTMLElement>(selector: string) => [...root.querySelectorAll<T>(selector)];
  const get = <T extends HTMLElement = HTMLButtonElement>(selector: string) => {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  const settle = async () => {
    await vi.waitFor(() => {
      if (state.phase() === "loading" || state.busy()) throw new Error("Still busy");
    });
    await fixture.whenStable();
  };
  const calls = (method: string) =>
    request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
  const texts = (selector: string) =>
    all(selector).map((element) => element.textContent.replaceAll(/\s+/gu, " ").trim());
  return { state, fixture, confirm, navigate, navigateTab, all, get, settle, calls, texts };
}

const list = (...worktrees: WorktreeRecord[]) => ({
  "worktrees.list": async () => ({ worktrees }),
});

describe("the worktrees page", () => {
  it("shows the rows of each group with what is known about them", async () => {
    const page = await open(
      list(
        worktree("feature-with-a-long-name", { branch: "feature/with-a-long-name" }),
        worktree("board", { ownerKind: "workboard", ownerId: "card-1", repoRoot: "/tmp/other" }),
        worktree("gone", { removedAt: 4 }),
      ),
    );
    await page.settle();
    expect(page.texts("h1")).toEqual(["Sessions – Worktrees"]);
    expect(page.texts(".session-list__heading")).toEqual(["Active 2", "Restorable 1"]);
    expect(page.get(".session-row__title").title).toBe("feature-with-a-long-name");
    expect(page.get(".session-row__title").textContent.trim()).toBe("feature-with-a-long-name");
    expect(page.get(".session-row__fact--mono").title).toBe("feature/with-a-long-name");
    expect(page.texts(".session-row__facts").at(1)).toContain("other");
    expect(page.texts(".worktree-row__restore")).toEqual(["Restore"]);
    const remove = page.get('button[aria-label="Delete: board"]');
    expect(remove.getAttribute("aria-describedby")).toBe("worktree-facts-board");
    expect(page.get("#sessions-hub-panel").getAttribute("aria-labelledby")).toBe(
      page.all("cds-tab")[2]!.id,
    );
  });

  it("links to the session that owns a worktree", async () => {
    const page = await open({
      ...list(worktree("owned", { ownerKind: "session", ownerId: "agent:main:notes" })),
      "worktrees.sessionOwners": async () => ({
        sessions: [
          { requestedKey: "agent:main:notes", key: "agent:main:notes", label: "Launch notes" },
        ],
      }),
    });
    await page.settle();
    await vi.waitFor(() => expect(page.texts(".worktree-row__owner")).toEqual(["Launch notes"]));
    const link = page.get<HTMLAnchorElement>(".worktree-row__owner");
    expect(link.getAttribute("href")).toMatch(/^\/chat\//u);
    link.click();
    expect(page.navigate).toHaveBeenCalledWith("chat", expect.anything());
  });

  it("deletes a worktree and gives the focus back to its button", async () => {
    let refuse = true;
    const page = await open({
      ...list(worktree("one")),
      "worktrees.remove": async () => {
        if (refuse) throw new Error("the checkout is busy");
        return { removed: true, snapshotRef: "refs/one" };
      },
    });
    await page.settle();
    const remove = page.get('button[aria-label="Delete: one"]');
    remove.focus();
    page.confirm.mockImplementation(async () => {
      // What the dialog leaves behind when its trigger is disabled.
      remove.blur();
      return true;
    });
    remove.click();
    await vi.waitFor(() => expect(page.texts("app-inline-alert").join()).toContain("busy"));
    await page.settle();
    expect(document.activeElement).toBe(remove);
    expect(page.confirm).toHaveBeenCalledOnce();
    refuse = false;
    page.confirm.mockResolvedValue(false);
    remove.click();
    await page.settle();
    expect(page.calls("worktrees.remove")).toHaveLength(1);
  });

  it("has the same actions in the menu of the row", async () => {
    const page = await open(
      list(
        worktree("stopped", {
          cleanup: { state: "preserved", reason: "blocked", attempts: 3, nextAttemptAt: null },
        }),
      ),
    );
    await page.settle();
    expect(page.texts(".worktree-row__warning")[0]).toMatch(/^Cleanup stopped/u);
    expect(page.texts(".worktree-row__retry")).toEqual(["Retry cleanup"]);
    const remove = vi.spyOn(page.state, "remove").mockResolvedValue(true);
    const copy = vi.spyOn(page.state, "copy").mockResolvedValue();
    const more = page.get('button[aria-label="Worktree actions: stopped"]');
    const choose = async (label: string) => {
      more.click();
      await page.fixture.whenStable();
      const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        ({ textContent }) => textContent.trim() === label,
      );
      item!.click();
      await page.fixture.whenStable();
    };
    await choose("Copy path");
    await choose("Copy branch name");
    await choose("Retry cleanup");
    expect(copy.mock.calls).toEqual([["/tmp/repo/.worktrees/stopped"], ["main"]]);
    expect(remove).toHaveBeenCalledOnce();
  });

  it("offers a failed first read again", async () => {
    let fail = true;
    const first = Promise.withResolvers<void>();
    const page = await open({
      "worktrees.list": async () => {
        await first.promise;
        if (fail) throw new Error("list failed");
        return { worktrees: [] };
      },
    });
    await page.fixture.whenStable();
    expect(page.all("app-session-skeleton-rows")).toHaveLength(1);
    first.resolve();
    await page.settle();
    expect(page.texts("app-inline-alert")[0]).toContain("list failed");
    expect(page.all("app-retry-action")).toHaveLength(1);
    fail = false;
    page.get(".sessions-empty cds-button").click();
    await vi.waitFor(() => expect(page.state.phase()).toBe("ready"));
    await page.settle();
    expect(page.texts(".sessions-empty__message")).toEqual(["No managed worktrees."]);
    expect(page.all("app-inline-alert")).toHaveLength(0);
  });

  it("only shows the worktrees to people without admin access", async () => {
    const page = await open(list(worktree("one"), worktree("gone", { removedAt: 1 })), {
      scopes: ["operator.read"],
    });
    await page.settle();
    expect(page.all('app-inline-alert[role="note"]')).toHaveLength(1);
    for (const selector of [
      ".worktrees-cleanup",
      ".worktrees-new",
      ".worktree-row__restore",
      'button[aria-label="Delete: one"]',
    ]) {
      expect(page.get(selector).disabled).toBe(true);
      expect(page.get(selector).title).toBe(page.get(".worktrees-new").title);
      expect(page.get(selector).title).not.toBe("");
    }
    expect(page.get('button[aria-label="Worktree actions: one"]').disabled).toBe(false);
    expect(page.calls("worktrees.branches")).toEqual([]);
  });

  it("creates a worktree from a branch or a reference that is not listed", async () => {
    const page = await open({
      ...list(worktree("one", { repoRoot: "/work/other" })),
      "worktrees.branches": async () => ({ branches: [{ name: "main" }, { name: "develop" }] }),
      "worktrees.create": async () => worktree("new"),
    });
    await page.settle();
    const toggle = page.get(".worktrees-new");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    toggle.click();
    await vi.waitFor(() => expect(page.state.createBranches()).toHaveLength(2));
    await page.fixture.whenStable();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(page.get("#worktrees-create-repo").textContent).toContain("/work/main");
    const choose = async (field: string, label: string) => {
      page.get(field).click();
      await page.fixture.whenStable();
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
        ({ textContent }) => textContent.includes(label),
      );
      option!.click();
      await page.fixture.whenStable();
    };
    await choose("#worktrees-base-ref", "develop");
    expect(page.state.createBaseRef()).toBe("develop");
    await choose("#worktrees-base-ref", "Enter a branch");
    const field = page.get<HTMLElementTagNameMap["cds-text-input"]>(
      "app-worktree-reference-field cds-text-input",
    );
    await field.updateComplete;
    await vi.waitFor(() => expect(document.activeElement).toBe(field));
    const native = field.shadowRoot!.querySelector("input")!;
    native.value = "v1.2.3";
    native.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    await page.fixture.whenStable();
    page.get(".worktrees-create").click();
    await vi.waitFor(() => expect(page.state.createOpen()).toBe(false));
    expect(page.calls("worktrees.create")).toEqual([
      expect.objectContaining({ repoRoot: "/work/main", baseRef: "v1.2.3" }),
    ]);
  });

  it("changes to another page of the hub", async () => {
    const page = await open(list());
    await page.settle();
    page
      .all("cds-tab")[1]!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    expect(page.navigateTab).toHaveBeenCalledWith("projects");
  });
});
