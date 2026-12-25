import { TestBed } from "@angular/core/testing";
import { menuOwnsShortcut } from "@ui/components/menu-shortcuts.ts";
import type { ChatModelAccountSection } from "@ui/pages/chat/components/chat-model-account-control.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ChatModelPicker } from "./chat-model-picker";
import type { ChatModelPickerOption, ModelPickerOptions } from "./model-picker-types";
import {
  createPickerContext,
  installPickerLayout,
  modelOption,
  modelPickerOptions,
  operatorHello,
} from "./testing/model-picker-page";

prepareJsdomForPopovers();

const TRIGGER = "[data-chat-model-select]";
const SEARCH = "[data-chat-model-search]";
const row = (value: string) => `[data-chat-model-option="${value}"]`;
const tab = (id: string) => `[data-tab-value="${id}"]`;

const models = [
  modelOption("openai", "current", { value: "fixture/current", commitValue: "fixture/current" }),
  modelOption("openai", "fast"),
  modelOption("anthropic", "opus"),
  modelOption("anthropic", "sonnet"),
];

const ready = {
  status: "ready",
  hasSnapshot: true,
} as ModelPickerOptions["modelCatalogState"];

const failedOption = (
  provider: string,
  id: string,
  unavailableReason: ChatModelPickerOption["unavailableReason"],
) => modelOption(provider, id, { disabled: true, unavailableReason });

async function mountPicker(
  overrides: Partial<ModelPickerOptions> = {},
  application = createPickerContext(),
) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: application.context }],
  });
  let options = modelPickerOptions({
    modelOptions: models,
    modelCatalogState: ready,
    ...overrides,
  });
  const view = await mountView(ChatModelPicker, { options });
  return {
    ...view,
    options: () => options,
    async change(next: Partial<ModelPickerOptions>) {
      options = { ...options, ...next };
      await view.update({ options });
    },
    isOpen: () => view.get<HTMLDetailsElement>("details").open,
    async open() {
      await view.click(TRIGGER);
      await view.appears(".chat-controls__model-options, .chat-controls__model-catalog-state");
    },
    values: () =>
      view.all("[data-chat-model-option]").map((option) => option.dataset["chatModelOption"]),
    async type(query: string) {
      const search = view.get<HTMLInputElement>(SEARCH);
      search.focus();
      search.value = query;
      search.dispatchEvent(new Event("input", { bubbles: true }));
      await view.settle();
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  installPickerLayout();
});

describe("model picker view", () => {
  it("opens the model settings while there is no model, and the picker when one arrives", async () => {
    const onModelSetup = vi.fn();
    const view = await mountPicker({ modelOptions: [], onModelSetup });
    expect(view.find("details")).toBeNull();
    await view.click("[data-chat-model-setup]");
    expect(onModelSetup).toHaveBeenCalledOnce();
    await view.change({ modelOptions: models });
    expect(view.find("[data-chat-model-setup]")).toBeNull();
    expect(view.find(TRIGGER)).not.toBeNull();
  });

  it("opens with the focus in the search and returns it on Escape", async () => {
    const onOpenChange = vi.fn();
    const view = await mountPicker({ onOpenChange });
    const trigger = view.get(TRIGGER);
    trigger.focus();
    await view.open();
    const search = view.get<HTMLInputElement>(SEARCH);
    expect(document.activeElement).toBe(search);
    expect(search.getAttribute("aria-expanded")).toBe("true");
    for (const id of search.getAttribute("aria-controls")?.split(" ") ?? []) {
      expect(document.getElementById(id)?.getAttribute("role")).toBe("listbox");
    }
    await view.type("opus");
    expect(view.values()).toEqual(["anthropic/opus"]);
    expect(view.get(row("anthropic/opus")).id).toBe(search.getAttribute("aria-activedescendant"));
    await view.press("Escape");
    expect(search.value).toBe("");
    expect(view.isOpen()).toBe(true);
    await view.press("Escape");
    expect(view.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);

    await view.click(TRIGGER);
    expect(document.activeElement).toBe(search);
  });

  it("chooses with Enter in the search and closes on the button", async () => {
    const view = await mountPicker();
    view.get(TRIGGER).focus();
    await view.open();
    await view.type("sonnet");
    await view.press("Enter");
    expect(view.options().onModelSelect).toHaveBeenCalledExactlyOnceWith(
      "anthropic/sonnet",
      "main",
      undefined,
    );
    expect(view.isOpen()).toBe(false);
    expect(view.get(TRIGGER).getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(view.get(TRIGGER));
  });

  it("chooses a row by a click and by the keyboard, and never one that cannot be used", async () => {
    const view = await mountPicker({
      modelOptions: [...models, failedOption("openai", "blocked", "auth-failed")],
    });
    await view.open();
    const blocked = view.get(row("openai/blocked"));
    expect(blocked.getAttribute("aria-disabled")).toBe("true");
    expect(blocked.tabIndex).toBe(-1);
    await view.click(row("openai/blocked"));
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
    expect(view.isOpen()).toBe(true);
    view.get(row("openai/fast")).focus();
    await view.press(" ");
    expect(view.options().onModelSelect).toHaveBeenCalledOnce();
    expect(view.isOpen()).toBe(false);
  });

  it("uses the digits and the slash inside the open picker", async () => {
    const view = await mountPicker();
    await view.open();
    view.get(row("openai/fast")).focus();
    await view.press("/");
    expect(document.activeElement).toBe(view.get(SEARCH));
    view.get(row("openai/fast")).focus();
    await view.press("2", { ctrlKey: true });
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
    await view.press("2");
    expect(view.options().onModelSelect).toHaveBeenCalledExactlyOnceWith(
      "openai/fast",
      "main",
      undefined,
    );
  });

  it("follows its owner, and stays closed while it is disabled", async () => {
    const view = await mountPicker({ open: true });
    await view.appears(row("openai/fast"));
    expect(view.isOpen()).toBe(true);
    expect(view.get(TRIGGER).getAttribute("aria-expanded")).toBe("true");
    await view.change({ open: false });
    expect(view.isOpen()).toBe(false);
    await view.change({ disabled: true, disabledReason: "Offline" });
    await view.click(TRIGGER);
    expect(view.isOpen()).toBe(false);
    const details = view.get<HTMLDetailsElement>("details");
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    await view.settle();
    expect(view.isOpen()).toBe(false);
    expect(view.get(TRIGGER).getAttribute("aria-description")).toBe("Offline");
  });

  it("shows one provider at a time and keeps the focus on the tabs", async () => {
    const view = await mountPicker();
    await view.open();
    expect(view.values()).toEqual(["fixture/current", "openai/fast"]);
    const pane = view.get(".chat-controls__model-pane");
    const before = pane.dataset["providerTransition"];
    view.get(tab("openai")).focus();
    await view.press("ArrowDown");
    expect(view.values()).toEqual(["anthropic/opus", "anthropic/sonnet"]);
    expect(document.activeElement).toBe(view.get(tab("anthropic")));
    expect(view.get(tab("anthropic")).getAttribute("aria-selected")).toBe("true");
    expect(pane.dataset["providerTransition"]).not.toBe(before);
    await view.press("ArrowUp", { altKey: true });
    expect(view.all("[data-tab-value]").map((entry) => entry.dataset["tabValue"])).toEqual([
      "anthropic",
      "openai",
    ]);
    expect(document.activeElement).toBe(view.get(tab("anthropic")));
    expect(view.text('[aria-live="polite"].sr-only')).toContain("1 / 2");
    await view.type("fast");
    expect(view.find('[role="tablist"]')).toBeNull();
  });

  it.each([
    ["ArrowDown", "anthropic/opus", ["anthropic/sonnet", "anthropic/opus"]],
    ["ArrowUp", "anthropic/sonnet", ["anthropic/sonnet", "anthropic/opus"]],
  ])("keeps the focus on a model that %s moves", async (key, moved, order) => {
    const view = await mountPicker({ modelOptions: models.slice(2) });
    await view.open();
    view.get(row(moved)).focus();
    await view.press(key, { altKey: true });
    expect(view.values()).toEqual(order);
    expect(document.activeElement).toBe(view.get(row(moved)));
  });

  it("owns a slash and the digits while its button has the focus", async () => {
    const view = await mountPicker();
    const trigger = view.get(TRIGGER);
    const picker = view.get("details");
    expect(menuOwnsShortcut(picker, "/")).toBe(false);
    await view.open();
    trigger.focus();
    expect(menuOwnsShortcut(picker, "/")).toBe(true);
    expect(menuOwnsShortcut(picker, "2")).toBe(true);
    await view.press("/");
    expect(document.activeElement).toBe(view.get(SEARCH));
  });

  it("moves a tab by dragging", async () => {
    const view = await mountPicker();
    await view.open();
    const dataTransfer = {
      setData: vi.fn(),
      setDragImage: vi.fn(),
      effectAllowed: "",
      dropEffect: "",
    };
    const drag = async (target: HTMLElement, type: string) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: 5,
        clientY: 9,
      });
      target.dispatchEvent(Object.assign(event, { dataTransfer }));
      await view.settle();
    };
    await drag(view.get(tab("anthropic")), "dragstart");
    await drag(view.get(tab("openai")), "dragover");
    expect(view.get('[role="tablist"]').hasAttribute("data-dragging")).toBe(true);
    expect(view.get(tab("anthropic")).hasAttribute("data-dragging")).toBe(true);
    await drag(view.get(tab("openai")), "drop");
    expect(view.get('[role="tablist"]').hasAttribute("data-dragging")).toBe(false);
    expect(view.get("[data-tab-value]").dataset["tabValue"]).toBe("anthropic");
  });

  it("stars a model without choosing it", async () => {
    const request = vi.fn<RequestHandler>(async () => ({ status: "ok", entries: {} }));
    const application = createPickerContext(request, {
      hello: operatorHello(),
      selfUser: { id: "operator" },
    });
    const view = await mountPicker({ sessionKey: "agent:research:main" }, application);
    await view.open();
    const star = '[data-chat-model-favorite="openai/fast"]';
    await view.appears(star);
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.get<HTMLButtonElement>(star).disabled).toBe(false);
    });
    view.get(star).focus();
    await view.press("Enter");
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
    expect(view.isOpen()).toBe(true);
    await view.click(star);
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
    expect(view.isOpen()).toBe(true);
    await vi.waitFor(() =>
      expect(request.mock.calls.filter(([method]) => method === "users.prefs.set")).toHaveLength(1),
    );
  });

  it("changes the context size on the row of the model in use", async () => {
    const onSelect = vi.fn(async () => undefined);
    const view = await mountPicker({
      contextWindow: {
        options: [
          { id: "200k", label: "200K", contextWindow: 200_000 },
          { id: "1m", label: "1M", contextWindow: 1_000_000 },
        ],
        selected: "1m",
        defaultId: "200k",
        disabled: false,
        onSelect,
      },
    });
    expect(view.text("[data-chat-model-context-badge]")).toBe("1M");
    await view.open();
    await view.click(".chat-controls__context-trigger");
    const [small] = view.all('[role="menuitemradio"]');
    small?.click();
    await view.settle();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("200k", "main");
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
    expect(view.isOpen()).toBe(true);
  });

  it("explains a missing sign-in and opens the setup of that provider", async () => {
    const onModelSetup = vi.fn();
    const view = await mountPicker({
      modelOptions: [
        failedOption("anthropic", "opus", "missing-auth"),
        failedOption("anthropic", "sonnet", "missing-auth"),
      ],
      selectedModelValue: "anthropic/opus",
      onModelSetup,
    });
    await view.open();
    expect(view.get("[data-chat-model-auth-state]").getAttribute("role")).toBe("status");
    await view.click("[data-chat-model-auth-state] cds-button");
    expect(onModelSetup).toHaveBeenCalledExactlyOnceWith("anthropic");
  });

  it("switches where the models of a provider run", async () => {
    const view = await mountPicker({
      modelOptions: [
        modelOption("anthropic", "opus", { agentRuntime: "openclaw", agentRuntimeId: "openclaw" }),
        modelOption("anthropic", "opus", {
          agentRuntime: "claude-cli",
          agentRuntimeId: "claude-cli",
        }),
      ],
      selectedModelValue: "anthropic/opus",
      selectedAgentRuntime: "openclaw",
    });
    await view.open();
    const segment = (runtime: string) =>
      `.chat-controls__runtime-segments [data-chat-model-runtime="${runtime}"]`;
    expect(view.get(segment("openclaw")).getAttribute("aria-pressed")).toBe("true");
    await view.click(".chat-controls__runtime-info");
    expect(view.all(".chat-controls__runtime-detail-label")).toHaveLength(2);
    await view.click(".chat-controls__runtime-details-close");
    expect(view.get(".chat-controls__runtime-info").getAttribute("aria-expanded")).toBe("false");
    await view.click(segment("claude-cli"));
    expect(view.options().onModelSelect).toHaveBeenCalledOnce();
    expect(view.isOpen()).toBe(true);
  });

  it("shows only the name of a model that the session keeps", async () => {
    const view = await mountPicker({ modelSelectionLocked: true });
    await view.click(TRIGGER);
    await view.appears(".chat-controls__locked-model");
    expect(view.text(".chat-controls__locked-model-value")).toBe("Current");
    expect(view.find(SEARCH)).toBeNull();
    expect(view.find("[data-chat-model-option]")).toBeNull();
    expect(view.get(".chat-controls__model-menu").hasAttribute("data-chat-model-compact")).toBe(
      true,
    );
  });

  it("offers other agents, and another try when they cannot be read", async () => {
    const onTargetSelect = vi.fn();
    const onTargetRetry = vi.fn();
    const failing = Promise.withResolvers<never>();
    const group = {
      id: "remote",
      label: "Remote",
      options: [],
      completion: { promise: failing.promise },
      errorLabel: "Remote is away",
    };
    const view = await mountPicker({
      // SAFETY: a group with the members that the picker reads.
      targetGroups: [group] as unknown as ModelPickerOptions["targetGroups"],
      onTargetRetry,
      onTargetSelect,
    });
    await view.open();
    await view.click(tab("target:remote"));
    expect(view.find('[data-chat-model-catalog-state="error"]')).toBeNull();
    failing.reject(new Error("away"));
    await view.appears('[data-chat-model-catalog-state="error"]');
    expect(view.text('[data-chat-model-catalog-state="error"]')).toContain("Remote is away");
    await view.click('[data-chat-model-target-retry="remote"]');
    expect(onTargetRetry).toHaveBeenCalledExactlyOnceWith("remote");
    const options = [{ value: "codex", label: "Codex" }];
    await view.change({
      targetGroups: [
        { ...group, options, completion: { promise: Promise.resolve(options) } },
      ] as unknown as ModelPickerOptions["targetGroups"],
    });
    await view.appears('[data-chat-model-target="codex"]');
    await view.click('[data-chat-model-target="codex"]');
    expect(onTargetSelect).toHaveBeenCalledExactlyOnceWith("remote", "codex");
    expect(view.isOpen()).toBe(false);
  });

  it("keeps a thousand models searchable with only the visible rows on the page", async () => {
    const view = await mountPicker({
      modelOptions: Array.from({ length: 1_000 }, (_, index) =>
        modelOption("openai", `model-${index}`),
      ),
      selectedModelValue: "openai/model-0",
    });
    await view.open();
    expect(view.find("[data-chat-model-more-toggle]")).not.toBeNull();
    await view.click("[data-chat-model-more-toggle]");
    expect(view.values().length).toBeLessThan(60);
    await view.type("model-999");
    expect(view.values()).toEqual(["openai/model-999"]);
    await view.type("no such model");
    expect(view.get<HTMLElement>("[data-chat-model-search-empty]").hidden).toBe(false);
  });
});

function accountSection(patch: Record<string, unknown> = {}) {
  const props = {
    selectionKind: "account",
    options: [
      { value: "work", label: "Work", description: "work@example.com" },
      { value: "home", label: "Home" },
      { value: "manage", label: "Manage accounts" },
    ],
    currentValue: "work",
    selectedIdentity: "Work",
    disabled: false,
    open: false,
    loading: null,
    error: null,
    onToggle: vi.fn(),
    onSelect: vi.fn(),
    onNextPage: undefined,
    ...patch,
  };
  // SAFETY: the members of the section that the picker reads.
  const section = {
    viewProps: () => props,
    onClose: vi.fn(),
    prefetch: vi.fn(),
  } as unknown as ChatModelAccountSection;
  return { props, section };
}

describe("accounts in the model picker", () => {
  it("lists the accounts of the provider and chooses one", async () => {
    const closed = accountSection();
    const view = await mountPicker({ accountSection: closed.section });
    await view.open();
    expect(closed.section.prefetch).toHaveBeenCalled();
    expect(view.text(".chat-controls__account-selection")).toBe("Work");
    await view.click(".chat-controls__account-trigger");
    expect(closed.props.onToggle).toHaveBeenCalledOnce();
    const opened = accountSection({ open: true });
    await view.change({ accountSection: opened.section });
    const account = (value: string) => `[data-chat-account-option="${value}"]`;
    expect(view.get(account("work")).getAttribute("aria-selected")).toBe("true");
    expect(view.find(`.chat-controls__account-footer ${account("manage")}`)).not.toBeNull();
    await view.click(account("home"));
    expect(opened.props.onSelect.mock.calls[0]?.[0]).toBe("home");
    expect(view.options().onModelSelect).not.toHaveBeenCalled();
  });

  it("waits for the first accounts, and says why they are missing", async () => {
    const view = await mountPicker({
      accountSection: accountSection({ loading: "initial" }).section,
    });
    await view.open();
    const trigger = view.get<HTMLButtonElement>(".chat-controls__account-trigger");
    expect(trigger.disabled).toBe(true);
    expect(view.find(".chat-controls__account-trigger app-spinner")).not.toBeNull();
    const failed = accountSection({ open: true, error: "Accounts are away", options: [] });
    await view.change({ accountSection: failed.section });
    expect(view.text(".chat-controls__account-error [role=alert]")).toBe("Accounts are away");
    await view.click(".chat-controls__account-error cds-button");
    expect(failed.props.onSelect.mock.calls[0]?.[0]).toBe("retry");
  });

  it("finds accounts with the search", async () => {
    const view = await mountPicker({ accountSection: accountSection().section });
    await view.open();
    await view.type("home");
    expect(view.values()).toContain("account:home");
  });
});
