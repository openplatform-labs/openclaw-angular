import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { FsListDirResult } from "@openclaw/gateway-protocol";
import { PlaceBrowserState } from "@ui/pages/new-session/place-browser-state.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createPlaceBrowser, type PlaceBrowserOptions } from "./place-browser";

const WORKSPACE: FsListDirResult = {
  path: "/workspace",
  parent: "/",
  home: "/home/test",
  entries: [
    { name: "packages", path: "/workspace/packages" },
    { name: ".cache", path: "/workspace/.cache", hidden: true },
  ],
};
const LOAD_FAILED = "Couldn’t show the folder’s contents. Enter the folder path again.";

function setup(initial: Partial<PlaceBrowserOptions> = {}) {
  const listDirectory = vi
    .fn<(path?: string) => Promise<FsListDirResult>>()
    .mockResolvedValue(WORKSPACE);
  const revision = signal(0);
  const changed = () => revision.update((count) => count + 1);
  const browser = new PlaceBrowserState(listDirectory, changed);
  onTestFinished(() => browser.reset());
  const overrides = signal(initial);
  const callbacks = {
    onBack: vi.fn(),
    onRegisterProject: vi.fn(),
    onClose: vi.fn(),
    onApplyFolder: vi.fn(),
  };
  const place = runInInjectionContext(createPageInjector(), () =>
    createPlaceBrowser(() => {
      revision();
      return {
        browser,
        id: "folders",
        label: "Folder",
        registerProjectPath: null,
        registeringProject: false,
        ...callbacks,
        ...overrides(),
      };
    }),
  );
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    TestBed.tick();
  };
  const press = (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent("keydown", { key, cancelable: true, bubbles: true, ...init });
    place.keydown(event);
    return event.defaultPrevented;
  };
  return {
    ...callbacks,
    browser,
    changed,
    listDirectory,
    place,
    press,
    settle,
    set: (next: Partial<PlaceBrowserOptions>) => overrides.set(next),
    open: async (path = WORKSPACE.path) => {
      await browser.navigate(path);
      await settle();
    },
  };
}

describe("folder browser", () => {
  it("keeps its rows through a failed refresh and recovery", async () => {
    const { browser, changed, listDirectory, open, place, press, set, settle } = setup();
    await open();
    const names = () => place.view().entries.map(({ name }) => name);
    expect(names()).toEqual(["packages", ".cache"]);

    const refresh = Promise.withResolvers<FsListDirResult>();
    listDirectory.mockReturnValueOnce(refresh.promise);
    const navigating = browser.navigate(WORKSPACE.path);
    await settle();
    expect(place.view()).toMatchObject({ loading: true, error: null });
    expect(names()).toEqual(["packages", ".cache"]);
    expect(press("ArrowDown")).toBe(true);
    expect(place.view().entries.map(({ active }) => active)).toEqual([true, false]);
    expect(place.view().activeId).toBe(place.view().entries[0]?.id);
    refresh.reject(new Error("Unavailable"));
    await navigating;
    await settle();
    expect(place.view()).toMatchObject({ loading: false, error: LOAD_FAILED });

    // Registering a project forgets the read, but the folder can be read meanwhile.
    browser.error = null;
    browser.readCompletion = null;
    changed();
    set({ registeringProject: true });
    await settle();
    expect(place.view()).toMatchObject({ loading: false, error: null, canUse: false });
    const concurrent = Promise.withResolvers<FsListDirResult>();
    listDirectory.mockReturnValueOnce(concurrent.promise);
    const browsing = browser.navigate(WORKSPACE.path);
    await settle();
    expect(place.view().loading).toBe(true);
    concurrent.reject(new Error("Unavailable"));
    await browsing;
    await settle();
    expect(place.view()).toMatchObject({ loading: false, error: LOAD_FAILED });
    browser.error = "Couldn't register project.";
    browser.readCompletion = null;
    changed();
    set({ registeringProject: false });
    await settle();
    expect(place.view().error).toBe("Couldn't register project.");

    await open();
    expect(place.view()).toMatchObject({ loading: false, error: null });
    expect(names()).toEqual(["packages", ".cache"]);
  });

  it("opens the highlighted folder, and scrolls to it", async () => {
    const { listDirectory, open, place, press, settle } = setup();
    await open();
    const row = document.createElement("div");
    row.scrollIntoView = vi.fn();
    const leave = place.attachEntry("/workspace/packages", row);
    press("ArrowDown");
    await settle();
    expect(row.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    leave();
    press("ArrowUp");
    press("ArrowDown");
    await settle();
    expect(row.scrollIntoView).toHaveBeenCalledOnce();
    listDirectory.mockClear();
    expect(press("Enter", { isComposing: true })).toBe(false);
    expect(listDirectory).not.toHaveBeenCalled();
    expect(press("Enter")).toBe(true);
    expect(listDirectory).toHaveBeenCalledWith("/workspace/packages");
    place.openEntry("/workspace/.cache");
    expect(listDirectory).toHaveBeenLastCalledWith("/workspace/.cache");
  });

  it("completes the path with Tab once, then lets the focus go on", async () => {
    const { open, place, press } = setup();
    await open();
    place.setDraft("/workspace/pack");
    expect(press("Tab", { shiftKey: true })).toBe(false);
    expect(press("Tab")).toBe(true);
    expect(place.view().draft).toBe("/workspace/packages");
    expect(press("Tab")).toBe(false);
  });

  it("says why the list is empty", async () => {
    const { listDirectory, open, place } = setup();
    await open();
    expect(place.view().empty).toBeNull();
    place.setDraft("/workspace/nothing");
    expect(place.view()).toMatchObject({ entries: [], empty: expect.any(String) });
    const noMatches = place.view().empty;
    listDirectory.mockResolvedValue({ ...WORKSPACE, entries: [] });
    await open();
    expect(place.view().empty).not.toBe(noMatches);
    expect(place.view().empty).not.toContain("newSession.");
  });

  it("goes up, and back to the picker from the top folder", async () => {
    const { listDirectory, onBack, open, place } = setup();
    await open();
    listDirectory.mockResolvedValue({ path: "/", home: "/home/test", entries: [] });
    place.up();
    expect(listDirectory).toHaveBeenLastCalledWith("/");
    expect(onBack).not.toHaveBeenCalled();
    await open("/");
    place.up();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("keeps Escape from closing the picker", () => {
    const { onBack, place } = setup();
    const root = document.body.appendChild(document.createElement("div"));
    onTestFinished(() => root.remove());
    const outside = vi.fn();
    root.addEventListener("keydown", (event) => place.escape(event));
    root.addEventListener("keydown", outside);
    for (const key of ["Escape", "a"]) {
      root.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }
    expect(onBack).toHaveBeenCalledOnce();
    expect(outside).toHaveBeenCalledOnce();
  });

  it("uses a complete path only, and registers the repository of the folder", async () => {
    const { onApplyFolder, onClose, onRegisterProject, place, set } = setup();
    place.setDraft("relative/folder");
    expect(place.view().canUse).toBe(false);
    place.use();
    expect(onApplyFolder).not.toHaveBeenCalled();
    place.register();
    expect(onRegisterProject).not.toHaveBeenCalled();
    set({ registerProjectPath: "/workspace" });
    expect(place.view().canRegister).toBe(true);
    place.register();
    expect(onRegisterProject).toHaveBeenCalledWith("/workspace");
    set({ registerProjectPath: "/workspace", registeringProject: true });
    expect(place.view().canRegister).toBe(false);
    set({});
    place.setDraft("/workspace/packages");
    expect(place.view().canUse).toBe(true);
    place.use();
    expect(onApplyFolder).toHaveBeenCalledWith("/workspace/packages");
    expect(onClose).toHaveBeenCalledOnce();
    place.close();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
