import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { fakeStore, gatewayContext } from "../testing/fake-store";
import { all, key, mountPart, one, text, texts, typeInto } from "../testing/mount-part";
import { UsageHeader } from "../shell/usage-header";

const NOTHING = { agent: [], channel: [], provider: [], model: [], tool: [] };

async function mount(queryDraft = "", prepare?: (store: ReturnType<typeof fakeStore>) => void) {
  const store = fakeStore();
  store.filters.update((filters) => ({ ...filters, queryDraft }));
  prepare?.(store);
  const view = await mountPart(UsageHeader, {}, [
    ...store.providers,
    { provide: APPLICATION_CONTEXT, useValue: gatewayContext() },
  ]);
  const { root, settle } = view;
  const row = (label: string) =>
    all(root, ".usage-filter-menu__field").find(
      (entry) => text(entry, ".oc-menu-item__label") === label,
    )!;
  return {
    ...view,
    store,
    row,
    openMenu: async () => {
      const trigger = one(root, ".usage-filter-menu__trigger");
      if (trigger.getAttribute("aria-expanded") !== "true") {
        trigger.click();
        await settle();
      }
    },
    /** Opens the submenu of a field. */
    openField: async (label: string) => {
      const trigger = row(label);
      trigger.focus();
      key(trigger, "ArrowRight");
      await settle();
      const surface = document.getElementById(trigger.getAttribute("aria-controls")!)!;
      const option = (name: string) =>
        all(surface, '[role="menuitemcheckbox"]').find(
          (entry) => text(entry, ".oc-menu-item__label") === name,
        );
      return { trigger, surface, option, options: () => texts(surface, ".name") };
    },
  };
}

const suggestions = (root: ParentNode) => texts(root, ".usage-filter-menu__suggestion");

it("has filter, display and refresh as one row of icon buttons", async () => {
  const { root } = await mount();
  const buttons = all(
    root,
    ".usage-view-options :is(button[aria-haspopup], app-refresh-button button)",
  );
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
    "Filters",
    "Display",
    "Refresh",
  ]);
});

it("names each part of the query and removes only that part", async () => {
  const { root, store, settle } = await mount('provider:openai "label:Team Planning" has:errors');
  const removals = () => all(root, ".usage-filter-chip__remove");
  const names = () => removals().map((button) => button.getAttribute("aria-label"));
  expect(names()).toEqual([
    "Remove filter: Provider",
    "Remove filter: Has errors",
    'Remove filter: "label:Team Planning"',
  ]);
  removals()[2]!.click();
  await settle();
  expect(store.filters().queryDraft.trim()).toBe("provider:openai has:errors");
  removals()[1]!.click();
  await settle();
  expect(store.filters().queryDraft.trim()).toBe("provider:openai");
  expect(names()).toEqual(["Remove filter: Provider"]);
  removals()[0]!.click();
  await settle();
  expect(root.querySelector(".usage-applied-row")).toBeNull();
});

it("clears the query and the creator together", async () => {
  const { root, store, settle } = await mount("model:a", (fake) =>
    fake.filters.update((filters) => ({ ...filters, creatorKey: "opaque" })),
  );
  expect(texts(root, ".usage-filter-chip span:is(.strong, .quiet)")).toEqual([
    ...["Started by", "is", "Selected identity"],
    ...["Model", "is", "a"],
  ]);
  one(root, ".usage-applied-row__clear").click();
  await settle();
  expect(store.clearQuery).toHaveBeenCalledOnce();
  expect(store.changeScope).toHaveBeenCalledWith({ creatorKey: null });
});

it("lists selected providers without calling an unknown inventory empty", async () => {
  const { store, settle, openMenu, openField } = await mount("provider:openai");
  await openMenu();
  const { surface, option } = await openField("Provider");
  expect(option("openai")?.getAttribute("aria-checked")).toBe("true");
  const search = one<HTMLInputElement>(surface, "input");
  const empty = () => surface.querySelector(".usage-value-picker__empty");
  typeInto(search, "anthropic");
  await settle();
  expect(empty()).toBeNull();
  store.filterOptions.set(NOTHING);
  await settle();
  expect(empty()?.textContent).toContain("anthropic");
  store.filterOptions.set({ ...NOTHING, provider: ["anthropic"] });
  await settle();
  expect(surface.querySelector("input")).toBe(search);
  expect(search.value).toBe("anthropic");
  expect(option("anthropic")).toBeDefined();
  expect(empty()).toBeNull();
  search.focus();
  store.changeQueryDraft.mockClear();
  expect(key(search, "Enter", { keyCode: 229 })).toBe(false);
  expect(document.activeElement).toBe(search);
  expect(store.changeQueryDraft).not.toHaveBeenCalled();
  search.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
  key(search, "Enter");
  expect(store.changeQueryDraft).toHaveBeenCalledExactlyOnceWith(
    "provider:openai provider:anthropic ",
  );
});

it("applies the query with Enter, but not while a word is composed", async () => {
  const { root, store, openMenu } = await mount();
  await openMenu();
  const input = one<HTMLInputElement>(root, ".usage-filter-menu__query input");
  expect(document.activeElement).toBe(input);
  expect(key(input, "Enter")).toBe(true);
  expect(store.applyQuery).toHaveBeenCalledOnce();
  store.applyQuery.mockClear();
  expect(key(input, "Enter", { isComposing: true })).toBe(false);
  expect(key(input, "Enter", { keyCode: 229 })).toBe(false);
  const end = new CompositionEvent("compositionend", { bubbles: true });
  input.dispatchEvent(end);
  const commit = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  Object.defineProperty(commit, "timeStamp", { value: end.timeStamp + 1 });
  input.dispatchEvent(commit);
  expect(store.applyQuery).not.toHaveBeenCalled();
});

it("leads from the query to the filters with the arrow key", async () => {
  const { root, openMenu, row } = await mount();
  await openMenu();
  const input = one<HTMLInputElement>(root, ".usage-filter-menu__query input");
  expect(key(input, "ArrowDown", { isComposing: true })).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(key(input, "ArrowDown")).toBe(true);
  expect(document.activeElement).toBe(row("Started by"));
});

it("keeps the list open while several values are chosen", async () => {
  const { root, settle, row, openMenu, openField, store } = await mount("", (fake) =>
    fake.filterOptions.set({ ...NOTHING, provider: ["clear", "second"] }),
  );
  await openMenu();
  const { trigger, option } = await openField("Provider");
  const first = option("clear")!;
  for (const provider of ["clear", "second"]) {
    option(provider)!.click();
    await settle();
    expect(option(provider)!.getAttribute("aria-checked")).toBe("true");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(row("Provider").textContent).toContain(provider === "clear" ? "clear" : "2");
  }
  expect(option("clear")).toBe(first);
  expect(store.filters().queryDraft).toBe("provider:clear provider:second ");
  one(root, ".usage-filter-menu__trigger").click();
  await settle();
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
});

it("follows the report with its suggestions, and orders selected values first", async () => {
  const { root, store, settle, openMenu, openField } = await mount(
    'label:"Team  Planning" provider:second',
    (fake) => fake.filterOptions.set({ ...NOTHING, provider: ["first", "second"] }),
  );
  await openMenu();
  expect(suggestions(root)).toEqual(["provider:second"]);
  const { options } = await openField("Provider");
  expect(options()).toEqual(["second", "first"]);
  store.filterOptions.set({ ...NOTHING, provider: ["first"] });
  await settle();
  expect(options()).toEqual(["second", "first"]);
  expect(suggestions(root)).toEqual([]);
  store.filterOptions.set({ ...NOTHING, provider: ["second-new"] });
  await settle();
  expect(options()).toEqual(["second", "second-new"]);
  one(root, ".usage-filter-menu__suggestion").click();
  expect(store.changeQueryDraft).toHaveBeenLastCalledWith(
    'label:"Team  Planning" provider:second-new ',
  );
});

it("goes on suggesting values after a field was suggested", async () => {
  const { root, store, settle, openMenu } = await mount("m", (fake) =>
    fake.filterOptions.set({ ...NOTHING, model: ["openai-model"] }),
  );
  await openMenu();
  const choose = async (label: string) => {
    all(root, ".usage-filter-menu__suggestion")
      .find((entry) => entry.textContent.trim() === label)!
      .click();
    await settle();
  };
  await choose("model:");
  expect(store.filters().queryDraft).toBe("model:");
  expect(suggestions(root)).toEqual(["model:openai-model"]);
  await choose("model:openai-model");
  expect(store.filters().queryDraft).toBe("model:openai-model ");
  expect(suggestions(root)).toEqual([]);
});

it("changes metric, breakdown, time zone, sessions and the pinned header", async () => {
  const { root, store, settle } = await mount();
  one(root, ".usage-display-menu__trigger").click();
  await settle();
  const metrics = all(root, ".usage-display-menu__metric button");
  expect(metrics.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
  metrics[1]!.click();
  await settle();
  expect(metrics.map((button) => button.getAttribute("aria-pressed"))).toEqual(["false", "true"]);
  const settings = () => all(root, ".usage-display-menu__setting");
  expect(settings().map((entry) => text(entry, ".oc-menu-item__details"))).toEqual([
    "Total",
    "UTC",
    "Historical lineage",
    "",
  ]);
  settings()[3]!.click();
  await settle();
  expect(store.toggleHeaderPinned).toHaveBeenCalledOnce();
  expect(settings()[3]!.getAttribute("aria-checked")).toBe("true");
  expect(root.classList.contains("pinned")).toBe(true);
  for (const [index, label] of [
    [0, "By provider"],
    [1, "Local"],
    [2, "Current instance"],
  ] as const) {
    const menu = one(root, ".usage-display-menu__trigger");
    if (menu.getAttribute("aria-expanded") !== "true") {
      menu.click();
      await settle();
    }
    const trigger = settings()[index]!;
    trigger.focus();
    key(trigger, "ArrowRight");
    await settle();
    const submenu = document.getElementById(trigger.getAttribute("aria-controls")!)!;
    all(submenu, '[role="menuitemradio"]')
      .find((entry) => text(entry, ".oc-menu-item__label") === label)!
      .click();
    await settle();
  }
  expect(store.changeDisplay).toHaveBeenCalledWith({ dailyChartMode: "by-provider" });
  expect(store.changeScope).toHaveBeenCalledWith({ timeZone: "local" });
  expect(store.changeScope).toHaveBeenCalledWith({ scope: "instance" });
});
