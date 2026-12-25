import { i18n } from "@ui/i18n/index.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { focused, press } from "../../../floating/testing/fixture";
import {
  showSessionGroupDefaultsDialog,
  type SessionGroupDefaultsOptions,
} from "../../substitutes/session-group-defaults-dialog";
import { renderSessionDialogs } from "../testing/dialog-fixture";

const FOLDER = "#session-group-defaults-folder-trigger";
const MODE = "#session-group-defaults-mode-trigger";
const POPOVER = ".session-group-defaults__folder-popover";
const PATH = 'openclaw-place-browser input[role="combobox"]';

async function open(overrides: Partial<SessionGroupDefaultsOptions> = {}) {
  const page = await renderSessionDialogs();
  const submit = vi.fn<SessionGroupDefaultsOptions["submit"]>(async () => null);
  const completed = showSessionGroupDefaultsDialog({
    group: "Project",
    defaults: { cwd: "/workspace/project", worktree: false },
    listDirectory: async () => ({ path: "/workspace", home: "/home/test", entries: [] }),
    inspectRepository: async () => "git",
    submit,
    ...overrides,
  });
  await page.settle();
  await page.settle();
  return { ...page, completed, submit };
}

it("finds a folder by keyboard, keeps the focus in its field and saves it", async () => {
  const listDirectory = vi.fn(async () => ({
    path: "/workspace",
    parent: "/",
    home: "/home/test",
    entries: ["packages", "tools"].map((name) => ({ name, path: `/workspace/${name}` })),
  }));
  const { button, click, completed, get, settle, submit } = await open({
    defaults: { cwd: "/workspace", worktree: false },
    inspectRepository: async () => "not_git",
    listDirectory,
  });
  await click(FOLDER);
  expect(focused()?.dataset["value"]).toBe("agent-workspace");
  await click('[data-value="browse"]');
  const field = get(PATH) as HTMLInputElement;
  expect(document.activeElement).toBe(field);
  field.value = "/workspace/to";
  field.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
  expect(get("[role='listbox']").textContent).toContain("tools");
  expect(get("[role='listbox']").textContent).not.toContain("packages");
  expect(document.activeElement).toBe(field);
  press("Tab");
  await settle();
  expect(field.value).toBe("/workspace/tools");
  expect(document.activeElement).toBe(field);
  await click(button("Use this folder"));
  expect(get(POPOVER).matches(":popover-open")).toBe(false);
  expect(get(FOLDER).textContent).toContain("tools");
  expect(document.activeElement).toBe(get(FOLDER));
  await click(button("Save"));
  await completed;
  expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "/workspace/tools", worktree: false });
});

it("goes back from the folders with Escape before it closes them", async () => {
  const { click, find, get, isOpen, settle } = await open();
  await click(FOLDER);
  await click('[data-value="browse"]');
  press("Escape");
  await settle();
  expect(find(PATH)).toBeNull();
  expect(get(POPOVER).matches(":popover-open")).toBe(true);
  expect(focused()?.dataset["value"]).toBe("agent-workspace");
  press("Escape");
  await settle();
  expect(get(POPOVER).matches(":popover-open")).toBe(false);
  expect(isOpen()).toBe(true);
});

it("chooses a worktree in the menu of environments", async () => {
  const { button, click, completed, get, submit } = await open();
  expect(get("[data-session-group-environment]").dataset["sessionGroupEnvironment"]).toBe("git");
  await click(MODE);
  const option = get('[data-environment-mode="worktree"]');
  expect(option.getAttribute("role")).toBe("menuitemradio");
  expect(get('[data-environment-mode="local"]').getAttribute("aria-checked")).toBe("true");
  await click(option);
  expect(get(MODE).dataset["value"]).toBe("worktree");
  await click(button("Save"));
  await completed;
  expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "/workspace/project", worktree: true });
});

it("clears the folder for the workspace of the agent, which closes the popover", async () => {
  const { button, click, completed, find, get, submit } = await open({
    inspectRepository: async () => "not_git",
  });
  expect(find(MODE)).toBeNull();
  await click(FOLDER);
  expect(get('[data-value="agent-workspace"]').getAttribute("aria-pressed")).toBe("false");
  await click('[data-value="agent-workspace"]');
  expect(get(POPOVER).matches(":popover-open")).toBe(false);
  await click(button("Save"));
  await completed;
  expect(submit).toHaveBeenCalledExactlyOnceWith({ cwd: "", worktree: false });
});

it("cannot be left while it saves, and shows a failure in its place", async () => {
  const save = Promise.withResolvers<string | null>();
  const submit = vi
    .fn<SessionGroupDefaultsOptions["submit"]>(async () => null)
    .mockReturnValueOnce(save.promise);
  const { button, click, completed, get, isOpen, settle } = await open({ submit });
  await click(button("Save"));
  expect(get(".session-group-defaults").getAttribute("aria-busy")).toBe("true");
  expect(button("Cancel").disabled).toBe(true);
  expect((get(FOLDER) as HTMLButtonElement).disabled).toBe(true);
  press("Escape");
  await settle();
  expect(isOpen()).toBe(true);
  save.resolve("Try saving again");
  await settle();
  expect(get('[role="alert"].session-group-defaults__error').textContent).toBe("Try saving again");
  await click(button("Save"));
  await completed;
  expect(submit).toHaveBeenCalledTimes(2);
});

it("takes another locale without replacing the focused control", async () => {
  await i18n.setLocale("en");
  onTestFinished(() => i18n.setLocale("en"));
  const { find, get, settle } = await open();
  const folder = get(FOLDER);
  const title = get("openclaw-dialog-header").textContent;
  folder.focus();
  await i18n.setLocale("de");
  await settle();
  expect(get("openclaw-dialog-header").textContent).not.toBe(title);
  expect(get("openclaw-dialog-header").textContent).toContain("Project");
  expect(find(FOLDER)).toBe(folder);
  expect(document.activeElement).toBe(folder);
});
