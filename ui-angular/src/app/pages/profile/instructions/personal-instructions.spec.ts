import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { profileHello } from "../state/testing/profile-fixture";
import { openProfile, type OpenOptions } from "../testing/open-profile";
import { PersonalInstructions } from "./personal-instructions";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));

const file = {
  agentId: "main",
  profileId: "profile-1",
  content: "Keep it concise.",
  hash: "hash-1" as string | null,
  missing: false,
};
const hello = (scopes = ["operator.read"], multipleProfiles = true) =>
  profileHello(scopes, {
    policy: { hasMultipleSessionSharingIdentities: multipleProfiles },
  });

function open(options: OpenOptions = {}) {
  const page = openProfile({
    component: PersonalInstructions,
    agents: [{ id: "main" }],
    ...options,
    snapshot: { hello: hello(), ...options.snapshot },
  });
  const editor = () => page.query<HTMLTextAreaElement>("#personal-instructions-content");
  return {
    ...page,
    editor,
    async loaded() {
      await page.settled(() => expect(editor()).toMatchObject({ disabled: false }));
    },
    write(content: string) {
      const area = editor()!;
      area.value = content;
      area.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      TestBed.tick();
    },
    save: () => page.get<HTMLButtonElement>(".personal-instructions__actions > button"),
    alert: () => page.text(page.query('[role="alert"]')),
    status: () => page.text(page.get('[role="status"]')),
  };
}

it("creates the file, counts what is written and refuses what is too long", async () => {
  const saved = Promise.withResolvers<unknown>();
  const page = open({
    handlers: {
      "users.personalFile.get": () => ({ ...file, content: "", hash: null, missing: true }),
      "users.personalFile.set": () => saved.promise,
    },
  });
  await page.loaded();
  expect(page.editor()!.getAttribute("aria-label")).toBe("Personal instructions");
  const guidance = page.get(`#${page.editor()!.getAttribute("aria-describedby")}`);
  expect(guidance.textContent).toContain("created when you save");
  expect(page.save().getAttribute("aria-disabled")).toBe("true");
  expect(page.findButton("Reload")).toBeNull();
  page.press(page.save());
  page.write("x".repeat(4001));
  expect(page.alert()).toContain("4,000");
  expect(page.save().getAttribute("aria-disabled")).toBe("true");

  page.write("New file");
  expect(page.alert()).toBe("");
  expect(page.status()).toBe("Unsaved changes");
  expect(page.save().getAttribute("aria-disabled")).toBeNull();
  const save = page.save();
  page.press(save);
  await page.settled(() => expect(save.getAttribute("aria-label")).toBe("Saving…"));
  expect(save.getAttribute("aria-disabled")).toBe("true");
  // It keeps the focus while it saves.
  expect(save.disabled).toBe(false);
  expect(page.editor()!.disabled).toBe(true);
  saved.resolve({ ...file, content: "New file", hash: "hash-2" });
  await page.settled(() => expect(page.status()).toBe("Saved"));
  expect(page.calls("users.personalFile.set")).toEqual([
    { agentId: "main", content: "New file", expectedHash: null },
  ]);
});

it("keeps a draft that could not be saved, and asks before it is dropped", async () => {
  let content = file.content;
  const page = open({
    handlers: {
      "users.personalFile.get": () => ({ ...file, content }),
      "users.personalFile.set": () => {
        throw new Error("Personal USER.md changed since read");
      },
    },
  });
  await page.loaded();
  page.write("My draft");
  page.press(page.save());
  await page.settled(() => expect(page.alert()).toContain("changed since read"));
  expect(page.alert()).toContain("Your draft is unchanged");
  expect(page.editor()!.value).toBe("My draft");

  content = "External edit";
  page.confirm.mockResolvedValue(false);
  page.press(page.button("Reload"));
  await page.settled(() => expect(page.confirm).toHaveBeenCalledOnce());
  expect(page.confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
  expect(page.calls("users.personalFile.get")).toHaveLength(1);
  page.confirm.mockResolvedValue(true);
  page.press(page.button("Reload"));
  await page.settled(() => expect(page.editor()!.value).toBe("External edit"));
  expect(page.alert()).toBe("");
});

it("is hidden on a gateway with one person", () => {
  const page = open({ snapshot: { hello: hello(["operator.read"], false) } });
  expect(page.element.hidden).toBe(true);
  expect(page.text()).toBe("");
  expect(page.request).not.toHaveBeenCalled();
});

it.each([
  ["Sign in with your personal profile", { selfUser: null }],
  ["You need permission to view your own sessions", { hello: hello([]) }],
])("says what is missing: %s", (reason, snapshot) => {
  const page = open({ snapshot });
  expect(page.text()).toContain(reason);
  expect(page.text()).not.toContain("operator.");
  expect(page.editor()).toBeNull();
  expect(page.request).not.toHaveBeenCalled();
});

it("tells a list of agents that loads, fails or is empty apart", async () => {
  const get = vi.fn(() => file);
  const page = open({ agents: undefined, handlers: { "users.personalFile.get": get } });
  page.agents.publish({ agentsList: null, agentsLoading: true });
  expect(page.query("app-settings-skeleton")).not.toBeNull();
  page.agents.publish({ agentsLoading: false, agentsError: "Roster unavailable" });
  expect(page.alert()).toContain("Roster unavailable");
  expect(page.text()).not.toContain("No agents yet");
  const before = page.agents.ensureList.mock.calls.length;
  page.press(page.button("Retry"));
  expect(page.agents.ensureList).toHaveBeenCalledTimes(before + 1);
  page.agents.publish({
    agentsError: null,
    agentsList: { defaultId: "main", mainKey: "main", agents: [] },
  });
  expect(page.text()).toContain("No agents yet");
  expect(get).not.toHaveBeenCalled();
});

it("keeps an unsaved text while the page has nothing to show", async () => {
  const page = open({ handlers: { "users.personalFile.get": () => file } });
  await page.loaded();
  const editor = page.editor();
  page.write("My draft");
  page.set("concealed", true);
  expect(page.element.hidden).toBe(true);
  page.set("concealed", false);
  expect(page.editor()).toBe(editor);
  expect(editor!.value).toBe("My draft");
});
