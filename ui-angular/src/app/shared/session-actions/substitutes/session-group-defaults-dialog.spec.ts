import { Component, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { CustomDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import {
  provideSessionGroupDefaultsDialog,
  SessionGroupDefaults,
  showSessionGroupDefaultsDialog,
  type SessionGroupDefaultsOptions,
} from "./session-group-defaults-dialog";

@Component({ template: "" })
class DefaultsView {}

const defaults = { cwd: "/workspace/project", worktree: false };
const listing = { path: "/workspace", parent: "/", home: "/home/test", entries: [] };

beforeEach(() =>
  TestBed.configureTestingModule({
    providers: [provideSessionGroupDefaultsDialog(DefaultsView)],
  }),
);
afterEach(() => vi.useRealTimers());

function open(overrides: Partial<SessionGroupDefaultsOptions> = {}) {
  TestBed.inject(EnvironmentInjector);
  const submit = overrides.submit ?? vi.fn(async () => null);
  const completed = showSessionGroupDefaultsDialog({
    group: "Project",
    defaults,
    listDirectory: async () => listing,
    inspectRepository: async () => "not_git",
    ...overrides,
    submit,
  });
  const dialog = TestBed.inject(DialogService).active() as CustomDialogRef<unknown>;
  const state = dialog.data;
  if (!(state instanceof SessionGroupDefaults)) {
    throw new Error("The dialog did not open");
  }
  return { completed, dialog, state, submit };
}
const waitForSave = (state: SessionGroupDefaults) =>
  vi.waitFor(() => expect(state.canSave()).toBe(true));

describe("showSessionGroupDefaultsDialog", () => {
  it("fails visibly while no component is installed", async () => {
    TestBed.resetTestingModule();
    await expect(
      showSessionGroupDefaultsDialog({
        group: "Project",
        defaults,
        listDirectory: async () => listing,
        inspectRepository: async () => "git",
        submit: async () => null,
      }),
    ).rejects.toThrow();
  });

  it("filters folders by what is typed and saves the completed one", async () => {
    const listDirectory = vi.fn(async () => ({
      ...listing,
      entries: ["packages", "tools"].map((name) => ({ name, path: `/workspace/${name}` })),
    }));
    const inspectRepository = vi.fn(async () => "not_git" as const);
    const { completed, state, submit } = open({
      defaults: { cwd: "/workspace", worktree: false },
      listDirectory,
      inspectRepository,
    });
    state.showBrowser();
    expect(state.browsing()).toBe(true);
    await vi.waitFor(() => expect(state.browser().view().entries).toHaveLength(2));
    state.browser().setDraft("/workspace/to");
    expect(
      state
        .browser()
        .view()
        .entries.map(({ name }) => name),
    ).toEqual(["tools"]);
    expect(state.browser().completeHighlighted()).toBe(true);
    expect(state.browser().draft).toBe("/workspace/tools");
    state.applyFolder(state.browser().usablePath() ?? "");
    expect(state.browsing()).toBe(false);
    expect(inspectRepository).toHaveBeenLastCalledWith("/workspace/tools");
    expect(state.folderLabel()).toBe("tools");
    await waitForSave(state);
    await state.save();
    await completed;
    expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "/workspace/tools", worktree: false });
    expect(listDirectory).toHaveBeenCalledExactlyOnceWith("/workspace");
  });

  it("offers a worktree only for a Git folder", async () => {
    const { completed, state, submit } = open({ inspectRepository: async () => "git" });
    expect(state.repository()).toBe("checking");
    expect(state.canChooseEnvironment()).toBe(false);
    state.chooseEnvironment("worktree");
    await waitForSave(state);
    expect(state.environment().value).toBe("local");
    state.chooseEnvironment("worktree");
    expect(state.environment().value).toBe("worktree");
    await state.save();
    await completed;
    expect(submit).toHaveBeenCalledExactlyOnceWith({ ...defaults, worktree: true });
  });

  it.each([
    { saved: true, selected: true },
    { saved: false, selected: true },
    { saved: true, selected: false },
  ])("keeps $saved → $selected when the same folder is chosen again", async (choice) => {
    const { state, submit } = open({
      defaults: { cwd: "/workspace", worktree: choice.saved },
      inspectRepository: async () => "git",
    });
    await waitForSave(state);
    state.chooseEnvironment(choice.selected ? "worktree" : "local");
    state.applyFolder("/workspace");
    await waitForSave(state);
    await state.save();
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      cwd: "/workspace",
      worktree: choice.selected,
    });
  });

  it("goes back to the workspace of the agent", async () => {
    const { state, submit } = open();
    state.applyFolder("");
    expect(state.folderLabel()).toBe("Use the agent workspace");
    await waitForSave(state);
    await state.save();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "", worktree: false });
  });

  it("retires a pending save, which then does not close the next dialog", async () => {
    const owner = new AbortController();
    const save = Promise.withResolvers<string | null>();
    const earlier = open({
      group: "Earlier",
      signal: owner.signal,
      submit: () => save.promise,
    });
    await waitForSave(earlier.state);
    const saving = earlier.state.save();
    expect(earlier.dialog.cancel()).toBe(false);
    owner.abort();
    await earlier.completed;
    const current = open({ group: "Current" });
    save.resolve(null);
    await saving;
    await waitForSave(current.state);
    expect(current.dialog.settled()).toBe(false);
    expect(TestBed.inject(DialogService).active()).toBe(current.dialog);
    expect(current.state.title()).toContain("Current");
    await current.state.save();
    await current.completed;
    expect(current.submit).toHaveBeenCalledExactlyOnceWith(defaults);
  });

  it("ignores a second request while it is open", async () => {
    const { completed, dialog, submit } = open();
    await showSessionGroupDefaultsDialog({
      group: "Unexpected",
      defaults,
      listDirectory: async () => listing,
      inspectRepository: async () => "git",
      submit,
    });
    expect(TestBed.inject(DialogService).active()).toBe(dialog);
    expect(dialog.cancel()).toBe(true);
    await completed;
    expect(submit).not.toHaveBeenCalled();
  });

  it.each(["returned", "rejected"] as const)("tries again after a %s failure", async (kind) => {
    const repository = Promise.withResolvers<"git">();
    const first = Promise.withResolvers<string | null>();
    const worktreeDefaults = { ...defaults, worktree: true };
    const submit = vi
      .fn<SessionGroupDefaultsOptions["submit"]>(async () => null)
      .mockReturnValueOnce(first.promise);
    const { completed, dialog, state } = open({
      defaults: worktreeDefaults,
      inspectRepository: () => repository.promise,
      submit,
    });
    await state.save();
    expect(submit).not.toHaveBeenCalled();
    repository.resolve("git");
    await waitForSave(state);
    expect(state.environment().value).toBe("worktree");
    const saving = state.save();
    void state.save();
    state.cancel();
    expect(dialog.settled()).toBe(false);
    expect(submit).toHaveBeenCalledExactlyOnceWith(worktreeDefaults);
    if (kind === "rejected") {
      first.reject(new Error("Try saving again"));
    } else {
      first.resolve("Try saving again");
    }
    await saving;
    expect(state.error()).toBe("Try saving again");
    expect(state.canSave()).toBe(true);
    const retry = state.save();
    expect(state.error()).toBeNull();
    await retry;
    await completed;
    expect(submit.mock.calls).toEqual([[worktreeDefaults], [worktreeDefaults]]);
  });

  it("drops the answer for an earlier folder and checks again without permission", async () => {
    const initial = Promise.withResolvers<"git">();
    const selected = Promise.withResolvers<"git">();
    const inspectRepository = vi
      .fn<SessionGroupDefaultsOptions["inspectRepository"]>(async () => "git")
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(selected.promise);
    const { state, submit } = open({
      defaults: { ...defaults, worktree: true },
      inspectRepository,
    });
    state.applyFolder("");
    expect(inspectRepository).toHaveBeenLastCalledWith(undefined);
    initial.resolve("git");
    await initial.promise;
    await Promise.resolve();
    expect(state.repository()).toBe("checking");
    selected.reject({ code: "FORBIDDEN", message: "missing scope: operator.admin" });
    await vi.waitFor(() => expect(state.repository()).toBe("restricted"));
    expect(state.canSave()).toBe(false);
    expect(state.canRetry()).toBe(true);
    void state.inspect();
    await waitForSave(state);
    expect(state.environment().value).toBe("local");
    await state.save();
    expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "", worktree: false });
  });

  it("says why a folder cannot be listed", async () => {
    const { state } = open({
      listDirectory: () => Promise.reject(new Error("The folder is not readable")),
    });
    state.showBrowser();
    await vi.waitFor(() =>
      expect(state.browserError()).toBe(
        "Couldn’t show the folder’s contents. Enter the folder path again.",
      ),
    );
    state.leaveBrowser();
    expect(state.browserError()).toBeNull();
  });

  it("follows a change of the locale", async () => {
    onTestFinished(() => i18n.setLocale("en"));
    const { state } = open();
    const english = state.title();
    await i18n.setLocale("de");
    await vi.waitFor(() => expect(state.title()).not.toBe(english));
    expect(state.title()).toBe(i18n.t("sessionsView.groupDefaultsTitle", { group: "Project" }));
  });
});
