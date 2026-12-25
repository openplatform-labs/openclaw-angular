import { findMenuShortcut } from "@ui/components/menu-shortcuts.ts";
import {
  loadModelProviderOrder,
  loadProviderModelOrder,
} from "@ui/pages/chat/components/model-provider-order.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubStorage } from "../../../pages/chat/composer-state/testing/composer-page";
import { createModelPickerPage, modelOption as option } from "./testing/model-picker-page";
import type { AccountSectionProps } from "./model-picker-rows";
import { resolveModelPickerTrigger } from "./model-picker-trigger";
import { modelPickerOptions } from "./testing/model-picker-page";

beforeEach(stubStorage);

function accountSection(
  onSelect: AccountSectionProps["onSelect"] = vi.fn(),
  selectionKind: AccountSectionProps["selectionKind"] = "automatic",
) {
  return {
    prefetch: undefined,
    onClose: vi.fn(),
    viewProps: (startIndex: number): AccountSectionProps => ({
      selectionKind,
      disabled: false,
      selectedIdentity: "Current account",
      options: [{ value: "current", label: "Needle account" }],
      currentValue: "current",
      open: false,
      error: null,
      loading: null,
      onNextPage: undefined,
      startIndex,
      onToggle: vi.fn(),
      onSelect,
    }),
  };
}

describe("the list of models", () => {
  it.each(
    [3, 9, 10].flatMap((count) => [false, true].map((recommended) => ({ count, recommended }))),
  )(
    "shows short provider lists without disclosure (count=$count, recommended=$recommended)",
    async ({ count, recommended }) => {
      const page = await createModelPickerPage({
        selectedModelValue: "fixture/model-0",
        modelOptions: [
          ...Array.from({ length: count }, (_, index) =>
            option("fixture", `model-${index}`, { recommended: recommended && index === 0 }),
          ),
          ...Array.from({ length: 20 }, (_, index) => option("other", `model-${index}`)),
        ],
      });
      expect(page.section("fixture")?.moreToggle !== undefined).toBe(count >= 10);
      if (count < 10) {
        expect(page.models()).toHaveLength(count);
      }
    },
  );

  it.each([
    {
      hasDefault: false,
      inherited: false,
      leading: ["fixture/model-299", "fixture/model-0", "fixture/model-1"],
      selectedIndex: 0,
    },
    {
      hasDefault: true,
      inherited: false,
      leading: ["fixture/model-0", "fixture/model-299", "fixture/model-1"],
      selectedIndex: 1,
    },
    {
      hasDefault: true,
      inherited: true,
      leading: ["fixture/model-0", "fixture/model-1", "fixture/model-2"],
      selectedIndex: 0,
    },
  ])(
    "keeps the selection in a bounded catalog (default=$hasDefault, inherited=$inherited)",
    async ({ hasDefault, inherited, leading, selectedIndex }) => {
      const page = await createModelPickerPage({
        modelOptions: Array.from({ length: 300 }, (_, index) =>
          option("fixture", `model-${index}`, {
            commitValue: hasDefault && index === 0 ? "" : `fixture/model-${index}`,
            label: `Model ${index}`,
            isDefault: hasDefault && index === 0,
          }),
        ),
        selectedModelValue: inherited ? "" : "fixture/model-299",
        sessionModelPinned: !inherited,
      });
      expect(page.values()).toHaveLength(9);
      expect(page.values().slice(0, 3)).toEqual(leading);
      expect(page.models()[selectedIndex]?.selected).toBe(true);
    },
  );

  it("forgets disclosure for removed providers", async () => {
    const modelOptions = [
      option("selected", "current"),
      ...Array.from({ length: 9 }, (_, index) =>
        option("other", `recommended-${index}`, { recommended: true }),
      ),
      option("other", "rest"),
    ];
    const page = await createModelPickerPage({
      modelOptions,
      selectedModelValue: "selected/current",
    });
    await page.selectTab("other");
    await page.click("[data-more]");
    expect(page.model("other/rest")).toBeDefined();

    await page.update({
      modelOptions: modelOptions.filter((entry) => entry.provider !== "other"),
    });
    expect(page.section("other")).toBeUndefined();
    await page.update({ modelOptions });
    expect(page.tabs().find((tab) => tab.id === "other")?.selected).toBe(false);
    await page.selectTab("other");
    expect(page.model("other/rest")).toBeUndefined();
    expect(page.section("other")?.moreToggle).toBeDefined();
  });

  it.each([false, true])(
    "drops the All models row once expanded and moves the focus on (rest disabled=%s)",
    async (restDisabled) => {
      const page = await createModelPickerPage({
        modelOptions: [
          ...Array.from({ length: 9 }, (_, index) =>
            option("fixture", `recommended-${index}`, { recommended: true }),
          ),
          option("fixture", "rest", { disabled: restDisabled }),
          option("other", "model"),
        ],
        selectedModelValue: "fixture/recommended-0",
      });
      expect(page.section("fixture")?.moreToggle?.label).toContain("1");
      expect(page.model("fixture/rest")).toBeUndefined();

      page.element("[data-more]")?.focus();
      await page.click("[data-more]");
      expect(page.section("fixture")?.moreToggle).toBeUndefined();
      const rest = page.model("fixture/rest");
      expect(rest).toBeDefined();
      expect(document.activeElement).toBe(
        restDisabled ? page.field() : document.getElementById(rest?.id ?? ""),
      );

      await page.selectTab("other");
      await page.selectTab("fixture");
      expect(page.section("fixture")?.moreToggle).toBeUndefined();
      expect(page.model("fixture/rest")).toBeDefined();
    },
  );

  it("keeps Anthropic runtime choices under one provider", async () => {
    const page = await createModelPickerPage({
      modelOptions: [
        option("anthropic", "claude-opus-4-8", { agentRuntimeId: "claude-cli" }),
        option("claude-cli", "claude-haiku-5-5"),
        option("anthropic", "claude-sonnet-5-5", { agentRuntimeId: "openclaw" }),
      ],
      selectedModelValue: "anthropic/claude-opus-4-8",
      authProfileId: "claude-cli:personal",
      modelAuthStatusResult: {
        ts: 1,
        providers: [
          {
            provider: "claude-cli",
            displayName: "Claude CLI",
            status: "ok",
            profiles: [
              {
                profileId: "claude-cli:personal",
                type: "oauth",
                status: "ok",
                displayName: "Claude Max",
                email: "you@example.com",
              },
            ],
          },
          {
            provider: "anthropic",
            displayName: "Anthropic",
            status: "static",
            profiles: [],
            apiKey: { source: "env" },
          },
        ],
      },
    });
    expect(page.picker.sections().map((section) => section.id)).toEqual(["anthropic"]);
    expect(page.values()).toHaveLength(3);
    expect(page.section("anthropic")?.heading?.auth?.label).toBe("Claude Max · you@example.com");
    expect(page.picker.rail()).toBeNull();
    expect(page.picker.singleProvider()).toBe(true);
  });

  it("keeps Default beside pinned runtime choices and clears both pins", async () => {
    const onModelSelect = vi.fn(async () => undefined);
    const runtimes = (id: string, isDefault = false) => [
      option("openai", id, {
        isDefault,
        commitValue: isDefault ? "" : `openai/${id}`,
        agentRuntime: "openclaw",
      }),
      option("openai", id, {
        label: `${id} codex`,
        agentRuntime: "codex",
        runtimeOverride: "codex",
      }),
    ];
    const page = await createModelPickerPage({
      modelOptions: [...runtimes("gpt-5.4", true), ...runtimes("gpt-5.4-mini")],
      selectedModelValue: "openai/gpt-5.4-mini",
      selectedAgentRuntime: "codex",
      onModelSelect,
    });
    expect(page.models().map((row) => row.label)).toEqual([
      "gpt-5.4",
      "gpt-5.4-mini codex",
      "gpt-5.4 codex",
    ]);
    page.models()[0]?.select(new MouseEvent("click"));
    expect(onModelSelect).toHaveBeenCalledWith("", "main", null);
  });

  it.each(["missing-auth", "auth-failed"] as const)(
    "keeps %s rows inert with one provider recovery action",
    async (unavailableReason) => {
      const onModelSetup = vi.fn();
      const onModelSelect = vi.fn(async () => undefined);
      const page = await createModelPickerPage({
        modelOptions: [
          option("openai", "one", { disabled: true, unavailableReason }),
          option("openai", "two", { disabled: true, unavailableReason }),
        ],
        selectedModelValue: "openai/one",
        modelAuthStatusResult: {
          ts: 1,
          providers: [
            { provider: "openai", displayName: "OpenAI", status: "missing", profiles: [] },
          ],
        },
        modelCatalogState: { hasSnapshot: true, status: "ready" },
        onModelSetup,
        onModelSelect,
      });
      expect(page.section("openai")?.heading?.auth).toBeUndefined();
      expect(page.models().map((row) => [row.inert, row.highlighted])).toEqual([
        [true, false],
        [true, false],
      ]);
      page.models()[0]?.select(new MouseEvent("click"));
      expect(onModelSetup).not.toHaveBeenCalled();
      expect(onModelSelect).not.toHaveBeenCalled();
      const auth = page.picker.auth();
      expect(auth).toMatchObject({
        provider: "openai",
        failed: unavailableReason === "auth-failed",
      });
      page.picker.setup()?.(auth?.provider);
      expect(onModelSetup).toHaveBeenCalledExactlyOnceWith("openai");
      expect(page.picker.status()).toBeNull();
    },
  );

  it("retains setup recovery when every model has an unsupported runtime", async () => {
    const onModelSetup = vi.fn();
    const page = await createModelPickerPage({
      modelOptions: [
        option("fixture", "unavailable", {
          disabled: true,
          unavailableReason: "unsupported-runtime",
        }),
      ],
      modelCatalogState: { hasSnapshot: true, status: "ready" },
      onModelSetup,
    });
    page.picker.status()?.setup?.run();
    expect(onModelSetup).toHaveBeenCalledOnce();
  });

  it("explains an empty restricted catalog without a second note", async () => {
    const page = await createModelPickerPage({
      modelCatalogState: {
        hasSnapshot: true,
        status: "ready",
        modelSelectionPolicy: { restricted: true, defaultModel: null },
      },
    });
    expect(page.picker.status()?.label).toBe("No models are permitted by your admin.");
    expect(page.picker.policyNote()).toBeUndefined();
    expect(page.picker.compact()).toBe(true);
  });

  it("shows only the model of a session that keeps it", async () => {
    const onClose = vi.fn();
    const page = await createModelPickerPage({
      modelOptions: [option("fixture", "current")],
      modelSelectionLocked: true,
      triggerModelLabel: "Pinned",
      accountSection: { ...accountSection(), onClose },
    });
    expect(page.picker.lockedLabel()).toBe("Pinned");
    expect(page.picker.sections()).toEqual([]);
    expect(page.picker.search.shown()).toBe(false);
    expect(page.picker.lockedAccounts()?.label).toBe("Account: Auto");
    page.picker.setOpen(false);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("search and keys", () => {
  it("ranks models, targets and accounts, also while targets still load", async () => {
    const onTargetSelect = vi.fn();
    const onAccount = vi.fn();
    const completion = Promise.withResolvers<readonly { value: string; label: string }[]>();
    const choices = [{ value: "remote", label: "Needle target" }];
    const group = {
      id: "target",
      label: "CLI agents",
      errorLabel: "Unavailable",
      options: [] as typeof choices,
      completion: { promise: completion.promise },
    };
    const modelOptions = [
      option("needle", "provider", { label: "Provider match" }),
      option("fixture", "disabled", { label: "Needle disabled", disabled: true }),
      option("fixture", "model", { label: "Needle model" }),
    ];
    const page = await createModelPickerPage({
      modelOptions,
      selectedModelValue: "needle/provider",
      targetGroups: [group],
      onTargetSelect,
      accountSection: accountSection(onAccount),
    });
    await page.selectTab("target:target");
    expect(page.section("target:target")?.state?.status).toBeNull();
    page.field()?.focus();
    await page.search("needle");
    const model = page.model("fixture/model");
    expect(page.picker.search.activeDescendant()).toBe(model?.id);
    expect(page.rows().find((row) => row.kind === "account")?.rank).toBe(2);

    await page.update({ targetGroups: [{ ...group, options: choices }] });
    completion.resolve(choices);
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.rows().some((row) => row.kind === "target")).toBe(true);
    });
    expect(document.activeElement).toBe(page.field());
    const ranked = () =>
      page.rows().toSorted((left, right) => (left.rank ?? 0) - (right.rank ?? 0));
    expect(ranked().map((row) => row.key.replace(/^\["|",null\]$/gu, ""))).toEqual([
      "fixture/disabled",
      "fixture/model",
      "target:target:remote",
      "account:current",
      "needle/provider",
    ]);
    const surface = page.root.querySelector("details") ?? undefined;
    const elementOf = (index: number) => document.getElementById(ranked()[index]?.id ?? "");
    expect(findMenuShortcut(surface, "1")).toBe(elementOf(1));
    expect(findMenuShortcut(surface, "2")).toBe(elementOf(2));
    expect(findMenuShortcut(surface, "3")).toBeUndefined();
    expect(findMenuShortcut(surface, "/")).toBe(page.field());
    expect(page.model("fixture/model")).toMatchObject({ highlighted: true, keyShortcuts: "1" });

    await page.press(page.field(), "ArrowDown");
    expect(page.picker.search.activeDescendant()).toBe(ranked()[2]?.id);
    await page.update({
      modelOptions: [option("fixture", "new", { label: "Needle new" }), ...modelOptions],
    });
    expect(page.rows().find((row) => row.highlighted)?.key).toBe("target:target:remote");
    await page.press(page.field(), "Enter");
    expect(onTargetSelect).toHaveBeenCalledWith("target", "remote");
    expect(onAccount).not.toHaveBeenCalled();
    expect(page.picker.open()).toBe(false);
  });

  it("reports a target that could not be loaded and tries again", async () => {
    const onTargetRetry = vi.fn();
    const completion = Promise.reject<never>(new Error("offline"));
    completion.catch(() => undefined);
    const failed = {
      id: "cli",
      label: "CLI agents",
      errorLabel: "Agents unavailable",
      options: [],
      completion: { promise: completion },
    };
    const page = await createModelPickerPage({
      modelOptions: [option("fixture", "current")],
      targetGroups: [failed],
      onTargetRetry,
    });
    await page.selectTab("target:cli");
    await vi.waitFor(async () => {
      await page.settle();
      expect(page.section("target:cli")?.state?.status?.label).toBe("Agents unavailable");
    });
    page.section("target:cli")?.state?.status?.retry?.run();
    expect(onTargetRetry).toHaveBeenCalledExactlyOnceWith("cli");
  });

  it("keeps shortcuts to unmodified keys outside the search and nested menus", async () => {
    const onModelSelect = vi.fn(async () => undefined);
    const page = await createModelPickerPage({
      modelOptions: [option("fixture", "current"), option("fixture", "other")],
      onModelSelect,
    });
    const surface = page.element("details");
    for (const init of [
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
      { isComposing: true },
    ]) {
      expect((await page.press(surface, "2", init)).defaultPrevented).toBe(false);
    }
    expect((await page.press(page.field(), "2")).defaultPrevented).toBe(false);
    const nested = document.createElement("div");
    nested.setAttribute("role", "menu");
    nested.setAttribute("popover", "auto");
    surface?.append(nested);
    expect((await page.press(nested, "2")).defaultPrevented).toBe(false);
    nested.remove();
    expect(onModelSelect).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement | null)?.blur();
    expect((await page.press(surface, "/")).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(page.field());
    // The first digit belongs to the row that can still be chosen, not to its own place.
    expect((await page.press(surface, "2")).defaultPrevented).toBe(true);
    expect(onModelSelect).toHaveBeenCalledWith("fixture/other", "main", undefined);
  });

  it("empties the search with Escape before the picker closes", async () => {
    const page = await createModelPickerPage({
      modelOptions: [option("fixture", "current"), option("fixture", "other")],
    });
    await page.search("other");
    expect(page.values()).toEqual(["fixture/other"]);
    const cleared: boolean[] = [];
    page.root.addEventListener("keydown", (event) =>
      cleared.push(page.picker.clearSearchOnEscape(event)),
    );
    await page.press(page.field(), "Escape");
    expect(page.picker.search.query()).toBe("");
    await page.press(page.field(), "Escape");
    expect(cleared).toEqual([true, false]);
    await page.search("nothing like this");
    expect(page.picker.search.empty()).toBe(true);
  });

  it("starts over after closing and gives the focus back to the button after a key", async () => {
    const onOpenChange = vi.fn();
    const onOpen = vi.fn();
    const page = await createModelPickerPage({
      open: false,
      modelOptions: [option("fixture", "current"), option("other", "model")],
      onOpenChange,
      onOpen,
    });
    expect(page.picker.mounted()).toBe(false);
    page.picker.setOpen(true);
    await page.settle();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(page.field());
    await page.selectTab("other");
    await page.search("model");
    await page.press(page.field(), "Enter");
    expect(page.picker.open()).toBe(false);
    expect(document.activeElement).toBe(page.element("button"));
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    page.picker.setOpen(true);
    await page.settle();
    expect(page.picker.search.query()).toBe("");
    expect(page.tabs().find((tab) => tab.selected)?.id).toBe("fixture");
    await page.update({ disabled: true });
    page.picker.setOpen(false);
    page.picker.setOpen(true);
    expect(page.picker.open()).toBe(false);
  });
});

describe("providers", () => {
  it("keeps the order that the keyboard gave them, and the chosen one", async () => {
    const options = {
      modelOptions: [option("first", "a"), option("second", "b")],
      selectedModelValue: "second/b",
    };
    const page = await createModelPickerPage(options);
    const order = () => page.tabs().map((tab) => tab.id);
    expect(order()).toEqual(["first", "second"]);
    expect(page.tabs()[1]).toMatchObject({ selected: true, tabIndex: 0 });
    await page.press(page.element('[data-tab="second"]'), "ArrowUp", { altKey: true });
    expect(order()).toEqual(["second", "first"]);
    expect(page.tabs()[0]?.selected).toBe(true);
    expect(page.picker.rail()?.announcement()).toBe("second, 1 / 2");
    expect(loadModelProviderOrder()).toEqual(["second", "first"]);
    await page.press(page.element('[data-tab="second"]'), "ArrowDown");
    expect(page.tabs()[1]).toMatchObject({ id: "first", selected: true, tabIndex: 0 });
    await page.press(page.element('[data-tab="first"]'), "Home");
    expect(page.tabs()[0]?.selected).toBe(true);
  });

  it("moves a model with Alt and an arrow, and remembers its place", async () => {
    const modelOptions = [
      option("fixture", "default", { isDefault: true, commitValue: "" }),
      option("fixture", "a"),
      option("fixture", "b"),
      option("other", "model"),
    ];
    const page = await createModelPickerPage({ modelOptions, selectedModelValue: "" });
    expect(page.model("fixture/default")?.reorder).toBeUndefined();
    const row = page.model("fixture/b");
    expect(row?.keyShortcuts).toContain("Alt+ArrowUp");
    await page.press(document.getElementById(row?.id ?? ""), "ArrowUp", { altKey: true });
    expect(page.values()).toEqual(["fixture/default", "fixture/b", "fixture/a"]);
    expect(Object.fromEntries(loadProviderModelOrder())).toEqual({
      fixture: ["fixture/b", "fixture/a"],
    });
    await page.search("fixture");
    expect(page.models().every((entry) => entry.reorder === undefined)).toBe(true);
  });

  it("chooses a runtime for the current model, or only for the list", async () => {
    const onModelSelect = vi.fn(async () => undefined);
    const onModelSetup = vi.fn();
    const runtimes = (provider: string, id: string, disabled = false) => [
      option(provider, id, { agentRuntime: "openclaw", agentRuntimeId: "openclaw" }),
      option(provider, id, {
        agentRuntime: "codex",
        agentRuntimeId: "codex",
        runtimeOverride: "codex",
        ...(disabled ? { disabled, unavailableReason: "missing-auth" as const } : {}),
      }),
    ];
    const page = await createModelPickerPage({
      modelOptions: [
        ...runtimes("one", "model"),
        ...runtimes("two", "model"),
        ...runtimes("three", "model", true),
      ],
      selectedModelValue: "one/model",
      selectedAgentRuntime: "openclaw",
      onModelSelect,
      onModelSetup,
    });
    const choose = async (runtime: string) => {
      const choice = page.picker.runtimes()?.find((entry) => entry.runtime === runtime);
      expect(choice).toBeDefined();
      if (choice) {
        page.picker.selectRuntime(choice);
      }
      await page.settle();
    };
    await choose("openclaw");
    expect(onModelSelect).not.toHaveBeenCalled();
    await choose("codex");
    expect(onModelSelect).toHaveBeenCalledExactlyOnceWith("one/model", "main", "codex");
    await page.selectTab("two");
    await choose("codex");
    expect(onModelSelect).toHaveBeenCalledOnce();
    expect(page.model("two/model")?.entry.agentRuntime).toBe("codex");
    await page.selectTab("three");
    await choose("codex");
    expect(onModelSetup).toHaveBeenCalledExactlyOnceWith("three");
  });
});

describe("the button", () => {
  it("opens setup directly for a settled empty catalog and picks again when models arrive", () => {
    const onModelSetup = vi.fn();
    const options = modelPickerOptions({
      modelCatalogState: { hasSnapshot: true, status: "ready" },
      onModelSetup,
    });
    expect(resolveModelPickerTrigger(options)).toMatchObject({
      kind: "setup",
      label: "Set up a model",
    });
    expect(resolveModelPickerTrigger({ ...options, disabled: true })).toMatchObject({
      kind: "setup",
      disabled: true,
    });
    expect(
      resolveModelPickerTrigger({ ...options, modelOptions: [option("fixture", "current")] }).kind,
    ).toBe("picker");
    expect(resolveModelPickerTrigger({ ...options, accountSection: accountSection() }).kind).toBe(
      "setup",
    );
    for (const status of ["loading", "error", "offline"] as const) {
      expect(
        resolveModelPickerTrigger({
          ...options,
          modelCatalogState: { hasSnapshot: true, status },
        }).kind,
      ).toBe("picker");
    }
  });

  it("keeps personal account recovery searchable with an empty catalog", async () => {
    const onAccount = vi.fn();
    const page = await createModelPickerPage({
      modelCatalogState: { hasSnapshot: true, status: "ready" },
      accountSection: accountSection(onAccount, "personal"),
      onModelSetup: vi.fn(),
    });
    expect(page.picker.trigger().kind).toBe("picker");
    await page.search("needle");
    await page.press(page.field(), "Enter");
    expect(onAccount).toHaveBeenCalledWith("current", expect.any(MouseEvent));
  });

  it("gives a model behind an unbranded proxy the icon of its maker", () => {
    const trigger = resolveModelPickerTrigger(
      modelPickerOptions({
        selectedModelValue: "cliproxy/claude-opus-5-5",
        modelOptions: [option("cliproxy", "claude-opus-5-5", { family: "anthropic" })],
      }),
    );
    expect(trigger.icon).toMatchObject({ provider: "cliproxy", family: "anthropic" });
    expect(
      resolveModelPickerTrigger(
        modelPickerOptions({
          selectedModelValue: "cliproxy/house-model",
          modelOptions: [option("cliproxy", "house-model")],
        }),
      ).icon,
    ).toBeUndefined();
  });

  it("says the scope, a chat-only model and an unusual context size", () => {
    const trigger = resolveModelPickerTrigger(
      modelPickerOptions({
        selectedModelValue: "fixture/current",
        modelOptions: [option("fixture", "current", { supportsTools: false })],
        selectionScopeDescription: "For this chat",
        contextWindow: {
          options: [
            { id: "standard", label: "Standard", contextWindow: 100_000 },
            { id: "extended", label: "Extended", contextWindow: 200_000 },
          ],
          selected: "extended",
          defaultId: "standard",
          disabled: false,
          onSelect: vi.fn(async () => undefined),
        },
      }),
    );
    expect(trigger.ariaLabel).toMatch(/: Current · .+\. For this chat$/u);
    expect(trigger.contextBadge).toBe("Extended");
  });
});
