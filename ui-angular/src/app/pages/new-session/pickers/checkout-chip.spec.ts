import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { DraftRepositoryState } from "@ui/pages/new-session/discovery.ts";
import { createRepositoryFixture } from "@ui/pages/new-session/draft-place-state.test-support.ts";
import type { DraftRepositoryRead } from "@ui/pages/new-session/draft-repository-state.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { CheckoutChip } from "./checkout-chip";
import {
  find,
  findAll,
  get,
  keydown,
  option,
  pageText,
  render,
  textOf,
  type,
} from "./testing/picker-fixture";

prepareJsdomForPopovers();

type Checkout = {
  remotePlacement: boolean;
  folderLabel: string;
  worktree: boolean;
  worktreeAvailable: boolean;
  baseRef: string;
  worktreeName: string;
  repository: DraftRepositoryState;
  currentCheckoutUnavailableReason?: string;
  remoteRepository?: boolean;
  cloudProfileId?: string;
  repositoryRead?: DraftRepositoryRead<unknown>;
  checkoutRead?: DraftRepositoryRead<unknown>;
};

const branches = (...names: string[]) => names.map((name) => ({ name, kind: "local" as const }));

function mountCheckout(overrides: Partial<Checkout> = {}, initiallyOpen = true) {
  const state = signal<Checkout>({
    remotePlacement: false,
    folderLabel: "OpenClaw",
    worktree: true,
    worktreeAvailable: true,
    baseRef: "main",
    worktreeName: "",
    repository: {
      kind: "git",
      repoRoot: "/repo",
      branches: branches("main"),
      headBranch: "main",
    },
    ...overrides,
  });
  const update = (next: Partial<Checkout>) => {
    state.update((current) => ({ ...current, ...next }));
    TestBed.tick();
  };
  const { state: place, browser, gateway } = createRepositoryFixture();
  Object.defineProperties(place, {
    worktree: { get: () => state().worktree },
    cloudProfileId: { get: () => state().cloudProfileId },
    worktreeName: { get: () => state().worktreeName },
    baseRef: { get: () => state().baseRef },
    remotePlacement: { get: () => state().remotePlacement },
    remoteRepository: {
      get: () => (state().remoteRepository ? { url: "https://example.com/repo.git" } : undefined),
    },
    currentCheckoutUnavailableReason: { get: () => state().currentCheckoutUnavailableReason },
    repositoryState: {
      get: () => ({ repositoryRead: state().repositoryRead, checkoutRead: state().checkoutRead }),
    },
    repository: { get: () => state().repository },
  });
  vi.spyOn(place, "worktreeAvailable").mockImplementation(() => state().worktreeAvailable);
  const open = signal(initiallyOpen);
  const calls = {
    selectWorktree: vi.spyOn(place, "selectWorktree").mockImplementation(() => undefined),
    setBaseRef: vi
      .spyOn(place, "setBaseRef")
      .mockImplementation((baseRef) => state.update((current) => ({ ...current, baseRef }))),
    setWorktreeName: vi
      .spyOn(place, "setWorktreeName")
      .mockImplementation((worktreeName) =>
        state.update((current) => ({ ...current, worktreeName })),
      ),
    focusComposer: vi.fn<() => void>(),
  };
  vi.spyOn(browser, "popoverOpen").mockImplementation((kind) => kind === "checkout" && open());
  vi.spyOn(browser, "popoverCallbacks").mockImplementation(() => ({
    popoverOpen: open(),
    onPopoverShow: () => open.set(true),
    onPopoverHide: () => open.set(false),
    onPopoverAfterHide: () => undefined,
  }));
  const params = (): NewSessionPlaceControlsOptions => {
    state();
    open();
    return {
      place,
      gateway,
      context: undefined,
      data: undefined,
      submitting: false,
      pendingPlacement: false,
      onConnectMachine: vi.fn(),
      onNavigate: vi.fn(),
      onChange: vi.fn(),
      onFocusComposer: calls.focusComposer,
    };
  };
  render(CheckoutChip, { params, folderLabel: () => state().folderLabel });
  return { ...calls, open, update, state };
}

async function openCheckout(overrides: Partial<Checkout> = {}) {
  const view = mountCheckout(overrides);
  await vi.waitFor(() => expect(find(".new-session-page__picker-root")).not.toBeNull());
  return view;
}

const baseRefField = () => get<HTMLInputElement>("#new-session-worktree-base-ref");
const nameField = () => get<HTMLInputElement>("[data-worktree-name]");
const suggestions = () =>
  findAll("[data-worktree-suggestion]").map((row) => row.dataset["worktreeSuggestion"]);
const describedBy = (field: HTMLElement) =>
  (field.getAttribute("aria-describedby") ?? "")
    .split(/\s+/u)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent.trim());

describe("checkout picker", () => {
  it.each([
    ["cloud", false, true, "main", undefined, "", "From main"],
    ["cloud", true, false, "", undefined, "", "Starting branch"],
    ["remote", true, false, "main", undefined, "x", "Remote checkout from main"],
    ["remote", true, false, "", undefined, "", "Remote checkout"],
    ["local", false, false, "main", "feature", "x", "feature"],
    ["local", false, false, "main", undefined, "", "Current checkout"],
    ["local", false, true, "main", "feature", "   ", "New worktree from main"],
    ["local", false, true, "", undefined, "", "New worktree"],
    ["local", false, true, "main", undefined, " x ", "Worktree · x"],
    ["cloud", true, true, "main", undefined, "x", "From main"],
  ] as const)(
    "%s repository=%s worktree=%s base=%s head=%s name=%s: %s",
    (destination, remoteRepository, worktree, baseRef, headBranch, worktreeName, label) => {
      mountCheckout(
        {
          remotePlacement: destination === "remote",
          cloudProfileId: destination === "cloud" ? "fixture-cloud" : undefined,
          remoteRepository,
          worktree,
          baseRef,
          worktreeName,
          repository: { kind: "git", repoRoot: "/repo", branches: [], headBranch },
        },
        false,
      );
      expect(textOf(".new-session-page__trigger-label")).toBe(label);
    },
  );

  it.each<[boolean, boolean, boolean, string?, boolean?]>([
    [false, false, false],
    [true, false, false],
    [true, false, false, "Use an isolated worktree for this project and agent"],
    [true, true, false],
    [false, true, true],
    [false, true, true, undefined, true],
  ])(
    "offers checkout choices (worktree=%s, remote=%s, repository=%s, reason=%s, empty=%s)",
    async (worktree, remotePlacement, remoteRepository, reason, emptyBranches) => {
      const view = await openCheckout({
        remotePlacement,
        currentCheckoutUnavailableReason: reason,
        remoteRepository,
        worktree,
        repository: {
          kind: "git",
          repoRoot: "/repo",
          branches: emptyBranches ? [] : branches("main"),
        },
      });
      if (worktree || remoteRepository) {
        expect(baseRefField().getAttribute("role")).toBe(emptyBranches ? null : "combobox");
        expect(baseRefField().hasAttribute("aria-expanded")).toBe(!emptyBranches);
        baseRefField().focus();
        TestBed.tick();
        expect(find('[role="listbox"]')?.getAttribute("aria-label")).toBe(
          emptyBranches ? undefined : "From",
        );
      }
      if (remoteRepository) {
        expect(option("checkout")).toBeNull();
        expect(option("worktree")).toBeNull();
        expect(find("[data-worktree-name]")).toBeNull();
        type(baseRefField(), "release/next");
        expect(view.setBaseRef).toHaveBeenCalledWith("release/next");
        expect(pageText()).toContain(
          "Clones OpenClaw on the selected device. No checkout is created on this computer.",
        );
        keydown(baseRefField(), "Enter");
        await vi.waitFor(() => expect(view.focusComposer).toHaveBeenCalledOnce());
        return;
      }
      const current = option("checkout");
      const isolated = option("worktree");
      expect(current?.getAttribute("aria-pressed")).toBe(String(!worktree));
      expect(current?.disabled).toBe(remotePlacement || Boolean(reason));
      expect(current?.getAttribute("title")).toBe(
        remotePlacement ? "Paired and cloud devices use a worktree" : (reason ?? null),
      );
      expect(isolated?.getAttribute("aria-pressed")).toBe(String(worktree));
      expect(isolated?.disabled).toBe(false);
      current?.click();
      isolated?.click();
      expect(view.selectWorktree.mock.calls).toEqual(
        remotePlacement || reason ? [[true]] : [[false], [true]],
      );
      expect(view.open()).toBe(true);
      expect(findAll(".new-session-page__picker-root input")).toHaveLength(worktree ? 2 : 0);
      expect(pageText().includes("Syncs OpenClaw to the selected device")).toBe(remotePlacement);
    },
  );

  it("finds branches beyond the initial suggestions without losing custom input", async () => {
    const view = await openCheckout({
      baseRef: "",
      worktreeName: "branch-search",
      repository: {
        kind: "git",
        repoRoot: "/repo",
        branches: [
          ...branches(...Array.from({ length: 8 }, (_, index) => `feature/${index}`)),
          { name: "release/customer-portal", kind: "remote" },
        ],
      },
    });
    const field = baseRefField();
    field.focus();
    type(field, "PORTAL");
    expect(suggestions()).toEqual(["release/customer-portal"]);
    keydown(field, "ArrowDown");
    keydown(field, "Enter");
    expect(view.setBaseRef).toHaveBeenLastCalledWith("release/customer-portal");
    expect(view.focusComposer).not.toHaveBeenCalled();
    type(field, "v3.1-custom");
    expect(suggestions()).toEqual([]);
    expect(baseRefField()).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("v3.1-custom");
    type(field, "");
    expect(suggestions()).toHaveLength(8);
  });

  it.each([12, 200])("stops at eight priority matches among %i branches", async (size) => {
    let visits = 0;
    const names = [
      "prehit-rare",
      "current",
      ...Array.from({ length: 8 }, (_, i) => (i % 2 ? "refs/hit-" : "hit-") + i),
      ...Array.from({ length: size - 11 }, (_, i) => "recent-" + i),
      "late/rare",
    ];
    const held = new Proxy(branches(...names), {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/u.test(key)) {
          visits += 1;
        }
        return Reflect.get(target, key, receiver);
      },
    });
    const view = await openCheckout({
      baseRef: "x",
      worktreeName: "sample",
      repository: { kind: "git", repoRoot: "/fixture", branches: held },
    });
    const field = baseRefField();
    field.focus();
    for (const [query, expected, needed] of [
      ["", names.slice(0, 8), 8],
      ["HIT", names.slice(2, 10), 10],
      ["rare", ["late/rare", "prehit-rare"], size],
    ] as const) {
      visits = 0;
      type(field, query);
      expect(suggestions()).toEqual(expected);
      expect(visits).toBe(needed);
      expect(document.activeElement).toBe(field);
    }
    keydown(field, "ArrowDown");
    keydown(field, "Enter");
    expect(field.value).toBe("late/rare");
    expect(view.focusComposer).not.toHaveBeenCalled();
    keydown(field, "Enter");
    await vi.waitFor(() => expect(view.focusComposer).toHaveBeenCalledOnce());
  });

  it("describes a disabled new worktree without calling the Git checkout invalid", async () => {
    await openCheckout({ worktree: false, worktreeAvailable: false });
    expect(option("worktree")?.disabled).toBe(true);
    expect(option("worktree")?.getAttribute("aria-description")).toBe(
      "A new worktree isn’t available for this workspace.",
    );
  });

  it("preserves editable fields through repository discovery failure and retry", async () => {
    const view = await openCheckout({
      folderLabel: "Fixture project",
      worktreeAvailable: false,
      repository: { kind: "checking", repoRoot: "/fixture" },
      currentCheckoutUnavailableReason: "Checking fixture checkout",
      baseRef: "typed-branch",
      worktreeName: "typed-name",
    });
    const [branch, name] = [baseRefField(), nameField()];
    const expectKept = () => {
      expect(baseRefField()).toBe(branch);
      expect(nameField()).toBe(name);
      expect(document.activeElement).toBe(name);
      expect([branch.value, name.value]).toEqual(["typed-branch", "typed-name"]);
    };
    name.focus();
    expect(branch.placeholder).toBe("Loading…");
    expect(option("checkout")?.disabled).toBe(true);
    view.update({
      repository: { kind: "unavailable", repoRoot: "/fixture" },
      currentCheckoutUnavailableReason: "Fixture checkout unavailable",
    });
    expect(branch.placeholder).toBe("From");
    expectKept();
    view.update({
      currentCheckoutUnavailableReason: undefined,
      repository: { kind: "git", repoRoot: "/fixture", branches: branches("main") },
      worktreeAvailable: true,
    });
    expect(branch.getAttribute("role")).toBe("combobox");
    expect(suggestions()).toEqual([]);
    expectKept();
    expect(option("checkout")?.disabled).toBe(false);
  });

  it("describes invalid Name without losing its branch preview or focus", async () => {
    await openCheckout();
    const name = nameField();
    name.focus();
    type(name, "-task");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(name)).toEqual([
      "Use 1–64 characters: a–z, 0–9, or hyphens. Start with a letter or number, or leave the name blank.",
      "Creates branch openclaw/-task in a separate checkout.",
    ]);
    type(name, "task");
    expect(name.getAttribute("aria-invalid")).toBeNull();
    expect(describedBy(name)).toEqual(["Creates branch openclaw/task in a separate checkout."]);
    expect(document.activeElement).toBe(name);
    type(name, "");
    expect(name.getAttribute("aria-invalid")).toBeNull();
    expect(describedBy(name)).toEqual([]);
    expect(name.placeholder).toBe("From session title");
    expect(document.activeElement).toBe(name);
  });

  it("leaves the keys of an input method alone", async () => {
    const view = await openCheckout({ worktreeName: "picker-fixes", baseRef: "" });
    for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
      for (const key of ["ArrowDown", "ArrowUp", "Enter"]) {
        expect(keydown(baseRefField(), key, composition).defaultPrevented).toBe(false);
        expect(baseRefField().hasAttribute("aria-activedescendant")).toBe(false);
        expect(view.open()).toBe(true);
      }
    }
  });

  it("keeps suggestion identities current and only confirms valid input", async () => {
    const view = await openCheckout({ worktreeName: "picker-fixes", baseRef: "" });
    const [branch, name] = [baseRefField(), nameField()];
    keydown(branch, "ArrowDown");
    const first = get('[data-worktree-suggestion="main"]');
    expect(branch.getAttribute("aria-activedescendant")).toBe(first.id);
    expect(first.getAttribute("aria-selected")).toBe("true");
    for (const key of ["ArrowDown", "ArrowUp"]) {
      expect(keydown(name, key).defaultPrevented).toBe(false);
      expect(name.hasAttribute("aria-activedescendant")).toBe(false);
    }

    type(name, "Not Valid");
    expect(textOf(".new-session-page__trigger-label")).toBe("Worktree · Not Valid");
    keydown(name, "Enter");
    expect(view.open()).toBe(true);

    const show = (...names: string[]) =>
      view.update({ repository: { kind: "git", repoRoot: "/repo", branches: branches(...names) } });
    show("main", "release");
    type(branch, "main");
    keydown(branch, "ArrowDown");
    show("release", "main");
    keydown(branch, "Enter");
    expect(view.setBaseRef).toHaveBeenLastCalledWith("main");
    expect(view.open()).toBe(true);

    type(branch, "");
    keydown(branch, "ArrowDown");
    const retired = get<HTMLButtonElement>('[data-worktree-suggestion="release"]');
    show("main", "next");
    expect(branch.hasAttribute("aria-activedescendant")).toBe(false);
    view.setBaseRef.mockClear();
    retired.click();
    expect(view.setBaseRef).not.toHaveBeenCalled();
    keydown(branch, "ArrowDown");
    keydown(branch, "ArrowDown");
    keydown(branch, "Enter");
    expect(view.setBaseRef).toHaveBeenCalledExactlyOnceWith("next");
  });

  it("closes with Escape in a field, and gives the focus to the trigger", async () => {
    const view = await openCheckout();
    nameField().focus();
    keydown(nameField(), "Escape");
    await vi.waitFor(() => expect(view.open()).toBe(false));
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(get("#new-session-checkout-trigger")),
    );
    expect(view.focusComposer).not.toHaveBeenCalled();
  });
});
