import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { fakeStore, gatewayContext } from "../testing/fake-store";
import { all, key, mountPart, one, text, texts, typeInto } from "../testing/mount-part";
import { FilterFields } from "./filter-fields.service";
import { FilterSheet } from "./filter-sheet";
import { valueRows } from "./value-rows";

const human = (id: string, label: string, profile = false): SessionUsageCreator => ({
  key: `profile:opaque-${id}`,
  sessionCount: 2,
  actor: {
    type: "human",
    id,
    label,
    identity: profile ? { type: "profile", id } : undefined,
  },
});
const alex = human("alex", "Alex Morgan", true);
const jordan = human("jordan", "Jordan Lee");

async function mountCreatorPicker() {
  const store = fakeStore();
  store.creatorOptions.set([alex, jordan]);
  store.changeScope({ creatorKey: alex.key });
  store.changeScope.mockClear();
  const view = await mountPart(FilterSheet, {}, [
    ...store.providers,
    FilterFields,
    { provide: APPLICATION_CONTEXT, useValue: gatewayContext() },
  ]);
  one(view.root, ".usage-filter-sheet__trigger").click();
  await view.settle();
  const picker = one(view.root, ".usage-creator-filter");
  const trigger = one<HTMLButtonElement>(picker, "app-usage-value-picker > button");
  return {
    ...view,
    store,
    picker,
    trigger,
    choices: () => texts(picker, '[role="menuitemradio"] .name'),
    choice: (label: string) =>
      all(picker, '[role="menuitemradio"]').find((row) => text(row, ".name") === label)!,
    open: async () => {
      if (trigger.getAttribute("aria-expanded") !== "true") {
        trigger.click();
        await view.settle();
      }
      expect(trigger.getAttribute("aria-expanded")).toBe("true");
    },
  };
}

it("lists matches with the selected and own values first", () => {
  const options = [
    { value: "a", label: "Alpha", count: 1 },
    { value: "b", label: "Beta", count: 5 },
    { value: "c", label: "Gamma", count: 3, secondary: "third letter" },
    { value: "me", label: "You", secondary: "Mira", pinned: true },
  ];
  const names = (query: string, keep: string[] = []) => {
    const { pinned, rest } = valueRows(options, query, new Set(keep));
    return [pinned.map(({ value }) => value), rest.map(({ value }) => value)];
  };
  expect(names("")).toEqual([["me"], ["b", "c", "a"]]);
  expect(names("", ["a"])).toEqual([
    ["me", "a"],
    ["b", "c"],
  ]);
  expect(names("letter THIRD")).toEqual([[], ["c"]]);
  expect(names("mira")).toEqual([["me"], []]);
  expect(names("nothing")).toEqual([[], []]);
});

it("keeps creators and their opaque keys through choice, refresh and search", async () => {
  const { root, store, picker, trigger, choices, choice, open, settle } =
    await mountCreatorPicker();
  expect(trigger.textContent).toContain("Alex Morgan");
  await open();
  expect(choices()).toEqual(["Alex Morgan", "Jordan Lee"]);
  expect(choice("Alex Morgan").getAttribute("aria-checked")).toBe("true");
  expect(root.textContent).not.toContain("opaque-");

  store.creatorOptions.set([]);
  await settle();
  expect(trigger.textContent).toContain("Selected identity");
  expect(choices()).toEqual(["Selected identity"]);
  expect(choice("Selected identity").getAttribute("aria-checked")).toBe("true");
  expect(root.textContent).not.toContain(alex.key);
  all(picker, "button")
    .find((button) => button.textContent.trim() === "Clear")!
    .click();
  expect(store.changeScope).toHaveBeenLastCalledWith({ creatorKey: null });
});

it("chooses the first match with Enter, but not while a word is composed", async () => {
  const { store, picker, trigger, choices, choice, open, settle } = await mountCreatorPicker();
  await open();
  const search = one<HTMLInputElement>(picker, "input");
  typeInto(search, "Jordan");
  await settle();
  expect(choices()).toEqual(["Jordan Lee"]);
  search.focus();
  const enter = (init: KeyboardEventInit = {}) =>
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init });
  const send = (event: KeyboardEvent) => {
    search.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(search);
    expect(store.changeScope).not.toHaveBeenCalled();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
  };
  send(enter({ isComposing: true }));
  send(enter({ keyCode: 229 }));
  const end = new CompositionEvent("compositionend", { bubbles: true });
  search.dispatchEvent(end);
  send(Object.defineProperty(enter(), "timeStamp", { value: end.timeStamp - 1 }));
  search.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
  expect(key(search, "Enter")).toBe(true);
  expect(store.changeScope).toHaveBeenLastCalledWith({ creatorKey: jordan.key });
  await settle();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");

  await open();
  expect(one<HTMLInputElement>(picker, "input").value).toBe("");
  choice("Jordan Lee").click();
  expect(store.changeScope).toHaveBeenLastCalledWith({ creatorKey: null });
  await settle();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

it("names the viewer and keeps them on top", async () => {
  const { store, picker, choices, open, settle } = await mountCreatorPicker();
  store.creatorOptions.set([{ ...alex, sessionCount: 9 }, human("viewer", "Vera", true)]);
  await open();
  await settle();
  expect(choices()).toEqual(["You", "Alex Morgan"]);
  expect(text(picker, ".secondary")).toBe("Vera");
});

it("selects every match of a query field at once and clears them again", async () => {
  const { root, store, settle } = await mountCreatorPicker();
  store.filterOptions.set({
    agent: [],
    channel: [],
    provider: ["openai", "openrouter", "anthropic"],
    model: [],
    tool: [],
  });
  await settle();
  const field = all(root, ".field").find((entry) => text(entry, ".name") === "Provider")!;
  one(field, "app-usage-value-picker > button").click();
  await settle();
  typeInto(one<HTMLInputElement>(field, "input"), "open");
  await settle();
  const action = () => one(field, "app-usage-picker-search .action");
  expect(action().textContent.trim()).toBe("Select all");
  action().click();
  await settle();
  expect(store.filters().queryDraft.trim()).toBe("provider:openai provider:openrouter");
  expect(text(field, ".value")).toBe("2");
  expect(texts(field, '[role="menuitemcheckbox"][aria-checked="true"]')).toHaveLength(2);
  expect(action().textContent.trim()).toBe("Clear");
  action().click();
  await settle();
  expect(store.filters().queryDraft.trim()).toBe("");
});
