import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import {
  stubStorage,
  toastRecorder,
} from "../../../pages/chat/composer-state/testing/composer-page";
import type { ModelPickerOptions } from "./model-picker-types";
import {
  createModelPickerPage,
  createPickerContext,
  modelOption as option,
  operatorHello,
} from "./testing/model-picker-page";

const KEY = "ui.modelFavorites:research";
const MODEL = "openai/small";

beforeEach(stubStorage);

/** The preferences of the Gateway, which refuses a write over a newer value. */
function preferences(entries: Record<string, unknown>): RequestHandler {
  return async (method, params) => {
    if (method === "users.prefs.get") {
      return { status: "ok", entries: { ...entries } };
    }
    if (method !== "users.prefs.set") {
      throw new Error(`Unexpected method: ${method}`);
    }
    const { entries: values, expectedEntries } = params as {
      entries: Record<string, unknown>;
      expectedEntries: Record<string, unknown>;
    };
    if (
      Object.entries(expectedEntries).some(
        ([name, expected]) => JSON.stringify(entries[name] ?? null) !== JSON.stringify(expected),
      )
    ) {
      return { status: "conflict" };
    }
    for (const [name, value] of Object.entries(values)) {
      if (value === null) {
        delete entries[name];
      } else {
        entries[name] = value;
      }
    }
    return { status: "ok" };
  };
}

async function mount(
  entries: Record<string, unknown> = {},
  overrides: Partial<ModelPickerOptions> = {},
  scopes?: readonly string[],
) {
  const request = vi.fn<RequestHandler>(preferences(entries));
  const application = createPickerContext(request, {
    hello: operatorHello(scopes),
    selfUser: { id: "operator" },
  });
  const onModelSelect = vi.fn(async () => undefined);
  const page = await createModelPickerPage(
    {
      sessionKey: "agent:research:main",
      modelOptions: [
        option("openai", "large"),
        option("openai", "small"),
        option("anthropic", "sonnet"),
      ],
      selectedModelValue: "openai/large",
      onModelSelect,
      ...overrides,
    },
    application,
  );
  const toasts = toastRecorder();
  const waitFor = (check: () => void) =>
    vi.waitFor(async () => {
      await page.settle();
      check();
    });
  const star = (value = MODEL) => page.model(value)?.favorite;
  const toggle = async (value = MODEL) => {
    star(value)?.toggle(new MouseEvent("click"));
    await page.settle();
  };
  await waitFor(() => {
    expect(request).toHaveBeenCalledWith("users.prefs.get", { keys: [KEY] });
  });
  await page.settle();
  const writes = () => request.mock.calls.filter(([method]) => method === "users.prefs.set");
  return {
    ...page,
    application,
    request,
    entries,
    toasts,
    waitFor,
    star,
    toggle,
    writes,
    onModelSelect,
  };
}

const enabled = (view: Awaited<ReturnType<typeof mount>>) =>
  view.waitFor(() => expect(view.star()?.disabled).toBe(false));

describe("favorite models", () => {
  it("asks for nothing before the picker opens", async () => {
    const request = vi.fn<RequestHandler>(preferences({}));
    const application = createPickerContext(request, {
      hello: operatorHello(),
      selfUser: { id: "operator" },
    });
    const page = await createModelPickerPage(
      { open: false, sessionKey: "agent:research:main" },
      application,
    );
    expect(request).not.toHaveBeenCalled();
    page.picker.setOpen(true);
    await page.settle();
    expect(request).toHaveBeenCalledExactlyOnceWith("users.prefs.get", { keys: [KEY] });
  });

  it("reads old entries with a runtime without writing, and compares with what it read", async () => {
    const raw = [
      JSON.stringify([MODEL, "openclaw"]),
      "anthropic/sonnet",
      JSON.stringify([MODEL, "claude-cli"]),
      "unknown/plain",
      '[7,"retained"]',
    ];
    const view = await mount({ [KEY]: raw });
    await view.waitFor(() => expect(view.star()?.selected).toBe(true));
    expect(view.writes()).toEqual([]);
    await view.selectTab("$favorites");
    expect(view.values()).toEqual([MODEL, "anthropic/sonnet"]);
    await view.selectTab("openai");
    await view.toggle("openai/large");
    const saved = [MODEL, "anthropic/sonnet", "unknown/plain", '[7,"retained"]', "openai/large"];
    await view.waitFor(() => expect(view.entries[KEY]).toEqual(saved));
    expect(view.request).toHaveBeenCalledWith("users.prefs.set", {
      entries: { [KEY]: saved },
      expectedEntries: { [KEY]: raw },
    });
  });

  it("uses one favorite for all runtimes of a model", async () => {
    const view = await mount(
      {},
      {
        modelOptions: ["openclaw", "codex"].flatMap((runtime) =>
          ["large", "small"].map((id) =>
            option("openai", id, {
              agentRuntime: runtime,
              agentRuntimeId: runtime,
              runtimeOverride: runtime,
            }),
          ),
        ),
        selectedAgentRuntime: "openclaw",
      },
    );
    await enabled(view);
    const before = view.model(MODEL)?.key;
    await view.toggle();
    await view.waitFor(() => expect(view.entries[KEY]).toEqual([MODEL]));
    await view.update({ selectedAgentRuntime: "codex" });
    expect(view.star()?.selected).toBe(true);
    expect(view.model(MODEL)?.key).not.toBe(before);
    await enabled(view);
    await view.toggle();
    await view.waitFor(() => expect(Object.hasOwn(view.entries, KEY)).toBe(false));
  });

  it("opens on the favorites again when they were shown last", async () => {
    const view = await mount({ [KEY]: [MODEL] }, { selectedModelValue: MODEL });
    const active = () => view.tabs().find((tab) => tab.selected)?.id;
    const reopen = async (selectedModelValue: string) => {
      await view.update({ open: false });
      await view.update({ open: true, selectedModelValue });
    };
    await view.waitFor(() => expect(view.tabs()[0]?.id).toBe("$favorites"));
    expect(view.tabs()[0]?.draggable).toBe(false);
    expect(active()).toBe("openai");
    await view.selectTab("$favorites");
    await reopen("openai/large");
    expect(active()).toBe("$favorites");
    expect(view.values()).toEqual([MODEL]);
    await view.selectTab("anthropic");
    await reopen(MODEL);
    expect(active()).toBe("openai");
  });

  it("keeps the places of the rows until the picker opens again", async () => {
    const view = await mount(
      {},
      {
        modelOptions: [
          option("openai", "default", { isDefault: true }),
          option("openai", "recommended", { recommended: true }),
          option("openai", "large"),
          option("openai", "small"),
          option("openai", "other"),
          option("anthropic", "sonnet"),
        ],
      },
    );
    await enabled(view);
    const before = view.values();
    expect(before).toEqual([
      "openai/default",
      "openai/large",
      "openai/recommended",
      MODEL,
      "openai/other",
    ]);
    await view.toggle();
    await view.waitFor(() => expect(view.entries[KEY]).toEqual([MODEL]));
    expect(view.values()).toEqual(before);
    await view.selectTab("$favorites");
    expect(view.values()).toEqual([MODEL]);
    await view.selectTab("openai");
    await view.update({ open: false });
    await view.update({ open: true });
    expect(view.values()).toEqual([
      "openai/default",
      "openai/large",
      MODEL,
      "openai/recommended",
      "openai/other",
    ]);
    expect(view.onModelSelect).not.toHaveBeenCalled();
  });

  it("moves the focus to the search when the focused favorite goes away", async () => {
    const view = await mount({ [KEY]: [MODEL] });
    await enabled(view);
    await view.selectTab("$favorites");
    view.element(`[data-star="${MODEL}"]`)?.focus();
    await view.click(`[data-star="${MODEL}"]`);
    await view.waitFor(() => expect(Object.hasOwn(view.entries, KEY)).toBe(false));
    expect(document.activeElement).toBe(view.field());
    expect(view.onModelSelect).not.toHaveBeenCalled();
  });

  it("takes a refused change back, reports it once, and offers to read again", async () => {
    const view = await mount({ [KEY]: [MODEL] });
    await enabled(view);
    await view.selectTab("$favorites");
    const write = Promise.withResolvers<unknown>();
    const readback = Promise.withResolvers<unknown>();
    view.request.mockImplementation((method) =>
      method === "users.prefs.set" ? write.promise : readback.promise,
    );
    await view.toggle();
    expect(view.picker.favorites.saving()).toBe(true);
    expect(view.values()).toEqual([]);
    expect(view.request).toHaveBeenLastCalledWith("users.prefs.set", {
      entries: { [KEY]: null },
      expectedEntries: { [KEY]: [MODEL] },
    });
    write.reject(new Error("Favorite save rejected"));
    await view.waitFor(() =>
      expect(view.toasts()).toMatchObject([
        { message: "Couldn’t save favorites.", severity: "error" },
      ]),
    );
    expect(view.tabs().find((tab) => tab.selected)?.id).toBe("$favorites");
    expect(view.values()).toEqual([MODEL]);
    expect(view.picker.favorites.saving()).toBe(false);
    expect(view.star()?.disabled).toBe(true);
    readback.reject(new Error("Favorite readback failed"));
    await view.waitFor(() => expect(view.picker.favorites.retryable()).toBe(true));
    expect(view.toasts()).toHaveLength(1);
    expect(view.values()).toEqual([MODEL]);
    view.request.mockResolvedValue({ status: "ok", entries: view.entries });
    view.picker.favorites.retry(new MouseEvent("click"));
    await enabled(view);
  });

  it("keeps a saved favorite when it cannot be read back", async () => {
    const view = await mount();
    await enabled(view);
    const readback = Promise.withResolvers<unknown>();
    view.request.mockImplementation(async (method) =>
      method === "users.prefs.set" ? { status: "ok" } : readback.promise,
    );
    await view.toggle();
    await view.waitFor(() =>
      expect(view.request).toHaveBeenLastCalledWith("users.prefs.get", { keys: [KEY] }),
    );
    readback.reject(new Error("Favorite readback failed"));
    const warning = { message: "Saved. Couldn’t refresh favorites.", severity: "warning" };
    await view.waitFor(() => expect(view.toasts().at(-1)).toMatchObject(warning));
    expect(view.star()).toMatchObject({ selected: true, disabled: true });
    await view.toggle();
    expect(view.writes()).toHaveLength(1);

    const raw = [JSON.stringify([MODEL, "openclaw"])];
    view.request.mockResolvedValue({ status: "ok", entries: { [KEY]: raw } });
    view.picker.favorites.retry(new MouseEvent("click"));
    await enabled(view);
    await view.toggle();
    expect(view.writes().at(-1)?.[1]).toEqual({
      entries: { [KEY]: null },
      expectedEntries: { [KEY]: raw },
    });
  });

  it("shows what somebody else saved after a conflict", async () => {
    const view = await mount();
    await enabled(view);
    view.request.mockImplementation(async (method) =>
      method === "users.prefs.get"
        ? { status: "ok", entries: { [KEY]: [JSON.stringify(["openai/large", null])] } }
        : { status: "conflict" },
    );
    await view.toggle();
    await view.waitFor(() =>
      expect(view.toasts().at(-1)?.message).toBe("Couldn’t save favorites."),
    );
    await view.waitFor(() => expect(view.star("openai/large")?.selected).toBe(true));
    expect(view.star()?.selected).toBe(false);
  });

  it.each(["viewer", "connection", "agent"])(
    "forgets a pending change when the %s changes",
    async (change) => {
      const view = await mount({ [KEY]: [MODEL] });
      await view.waitFor(() => expect(view.star()?.selected).toBe(true));
      await enabled(view);
      const write = Promise.withResolvers<unknown>();
      view.request.mockImplementation(async (method) =>
        method === "users.prefs.set" ? write.promise : { status: "ok", entries: {} },
      );
      await view.toggle();
      expect(view.star()?.disabled).toBe(true);
      const { gateway } = view.application;
      if (change === "viewer") {
        view.application.publish({ selfUser: { id: "other-operator" } });
      } else if (change === "connection") {
        Object.assign(gateway.snapshot.client ?? {}, { connectionGeneration: 1 });
        view.application.publish({});
      } else {
        await view.update({ sessionKey: "agent:other:main" });
      }
      await enabled(view);
      write.resolve({ status: "conflict" });
      await view.settle();
      expect(view.star()).toMatchObject({ selected: false, disabled: false });
      expect(view.toasts()).toHaveLength(0);
      expect(view.tabs().some((tab) => tab.id === "$favorites")).toBe(false);
    },
  );

  it("keeps the change of the shown agent when the save of the last one fails", async () => {
    const view = await mount();
    const previous = Promise.withResolvers<unknown>();
    const next = Promise.withResolvers<unknown>();
    const nextKey = "ui.modelFavorites:other";
    await enabled(view);
    view.request.mockImplementation(async (method, params) => {
      if (method !== "users.prefs.set") {
        return { status: "ok", entries: view.entries };
      }
      const { entries } = params as { entries: Record<string, unknown> };
      return Object.hasOwn(entries, KEY) ? previous.promise : next.promise;
    });
    await view.toggle();
    expect(view.star()?.selected).toBe(true);
    await view.update({ sessionKey: "agent:other:main" });
    await enabled(view);
    expect(view.star()?.selected).toBe(false);
    await view.toggle();
    expect(view.request).toHaveBeenLastCalledWith("users.prefs.set", {
      entries: { [nextKey]: [MODEL] },
      expectedEntries: { [nextKey]: null },
    });
    previous.reject(new Error("Save failed"));
    await view.settle();
    expect(view.picker.favorites.saving()).toBe(true);
    expect(view.star()?.selected).toBe(true);
    view.entries[nextKey] = [MODEL];
    next.resolve({ status: "ok" });
    await enabled(view);
    expect(view.star()?.selected).toBe(true);
    expect(view.toasts()).toHaveLength(0);
  });

  it("reads again when the preferences change elsewhere, and reports when it cannot", async () => {
    const view = await mount();
    await enabled(view);
    view.entries[KEY] = [MODEL];
    const changed = { profileId: "canonical-operator", keys: [KEY] };
    view.application.publishEvent("users.prefs.changed", changed);
    await view.waitFor(() => expect(view.star()?.selected).toBe(true));
    view.request.mockRejectedValue(new Error("Favorite read rejected"));
    view.application.publishEvent("users.prefs.changed", changed);
    await view.waitFor(() =>
      expect(view.toasts().at(-1)?.message).toBe("Couldn’t refresh favorites."),
    );
    expect(view.star()).toMatchObject({ selected: true, disabled: true });
  });

  it("does not write without operator write access", async () => {
    const view = await mount({}, {}, ["operator.read"]);
    expect(view.star()?.disabled).toBe(true);
    await view.toggle();
    expect(view.writes()).toEqual([]);
  });

  it("keeps the favorites of models that the catalog does not have now", async () => {
    const modelOptions = [
      option("openai", "large"),
      option("openai", "small"),
      option("anthropic", "sonnet"),
    ];
    const view = await mount({ [KEY]: ["openai/large"] }, { modelOptions });
    const hasTab = () => view.tabs().some((tab) => tab.id === "$favorites");
    await view.waitFor(() => expect(hasTab()).toBe(true));
    await view.update({ modelOptions: modelOptions.slice(1) });
    expect(hasTab()).toBe(false);
    await view.update({ modelOptions });
    expect(view.star("openai/large")?.selected).toBe(true);
    expect(hasTab()).toBe(true);
    expect(view.writes()).toEqual([]);
  });

  it("puts few rows of a thousand models on screen and finds each of them", async () => {
    const view = await mount(
      {},
      {
        modelOptions: Array.from({ length: 1000 }, (_, index) =>
          option("openai", `model-${index}`, {
            label: `Model ${String(index).padStart(4, "0")}`,
          }),
        ),
        selectedModelValue: "openai/model-0",
      },
    );
    await view.click("[data-more]");
    expect(view.models().length).toBeGreaterThan(5);
    expect(view.models().length).toBeLessThan(40);
    await view.search("Model 0999");
    expect(view.values()).toEqual(["openai/model-999"]);
    await view.waitFor(() => expect(view.star("openai/model-999")?.disabled).toBe(false));
    await view.toggle("openai/model-999");
    await view.waitFor(() => expect(view.entries[KEY]).toEqual(["openai/model-999"]));
  });

  it.each(["identity", "model lock"])("comes back after a temporary %s change", async (change) => {
    const view = await mount();
    await enabled(view);
    if (change === "identity") {
      view.application.publish({ selfUser: undefined });
    } else {
      await view.update({ modelSelectionLocked: true });
    }
    await view.settle();
    expect(view.star()).toBeUndefined();
    if (change === "identity") {
      view.application.publish({ selfUser: { id: "operator" } });
    } else {
      await view.update({ modelSelectionLocked: false });
    }
    await view.settle();
    expect(view.star()).toBeDefined();
  });
});
