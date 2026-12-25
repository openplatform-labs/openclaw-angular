import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogs, waitForSettled } from "../../pages/agents/state/testing/page-root";
import {
  createSettingsSidebar,
  type SettingsSidebarInput,
} from "../../pages/config/shell/settings-sidebar-state";
import {
  completeConfigContext,
  publishConfigSource,
} from "../../pages/config/shell/testing/config-page-fixture";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { createSettingsAgentChoice } from "./settings-agent-choice";
import { SettingsSidebar } from "./settings-sidebar";
import type { SettingsSidebarProps } from "./settings-sidebar-props";
import { saveState } from "./testing/save-state";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const AGENTS: { id: string; name: string; kind?: string; creatorAgentId?: string }[] = [
  { id: "main", name: "Main" },
  { id: "research", name: "Research" },
];

/** The settings of the test that runs. The page reads it while it is created. */
let context: ReturnType<typeof createContext>;

function createContext(agents = AGENTS, selectedId: string | null = "main") {
  const settingsAgentSelection = {
    state: { selectedId, scopeId: selectedId },
    set: vi.fn((agentId: string) => {
      settingsAgentSelection.state = { selectedId: agentId, scopeId: agentId };
      publishConfigSource(settingsAgentSelection);
    }),
  };
  const agentIdentity = {
    ensure: vi.fn(async (_ids: readonly (string | null | undefined)[]) => undefined),
    get: () => null,
    entries: () => [],
  };
  return {
    app: completeConfigContext({
      agents: { state: { agentsList: { agents } } },
      agentIdentity,
      settingsAgentSelection,
      runtimeConfig: {
        schemaRead: Promise.resolve({ ok: true, value: undefined }),
        state: { configSnapshot: null, configSchema: { type: "object" } },
      },
    }),
    agentIdentity,
    settingsAgentSelection,
  };
}

@Component({
  imports: [SettingsSidebar],
  template: `
    <app-settings-sidebar
      [presentation]="presentation()"
      [navigation]="navigation"
      [agents]="agents"
      pageTitle="Models"
      [connection]="connection()"
      [saveState]="saveState()"
      [footerStatus]="footerStatus()"
      [gatewayVersion]="gatewayVersion()"
      (exit)="exit()"
      (escape)="escape()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPage {
  readonly presentation = signal<SettingsSidebarProps["presentation"]>("sidebar");
  readonly connection = signal<GatewayStatusProps | null>(null);
  readonly footerStatus = signal<GatewayStatusProps | null>(null);
  readonly gatewayVersion = signal<string | null>(null);
  readonly saveState = signal(saveState());
  readonly state = signal<SettingsSidebarInput>({
    activeRouteId: "appearance",
    location: { pathname: "/settings/appearance", search: "", hash: "" },
    canAdmin: true,
    pluginTabs: [],
    activePluginTab: null,
    query: "",
  });
  readonly navigate = vi.fn();
  readonly exit = vi.fn();
  readonly escape = vi.fn();
  readonly navigation = createSettingsSidebar(context.app, this.state, {
    navigate: this.navigate,
    setQuery: (query) => this.state.update((state) => ({ ...state, query })),
  });
  readonly agents = createSettingsAgentChoice(context.app);
}

let fixture: ComponentFixture<TestPage>;
let page: TestPage;
let element: HTMLElement;

async function mount(
  change?: (page: TestPage) => void,
  created: ReturnType<typeof createContext> = createContext(),
) {
  context = created;
  fixture = TestBed.createComponent(TestPage);
  page = fixture.componentInstance;
  change?.(page);
  const root: unknown = fixture.nativeElement;
  if (!(root instanceof HTMLElement)) {
    throw new Error("The page has no element.");
  }
  element = root;
  document.body.append(element);
  await fixture.whenStable();
  await element.querySelector("cds-search")?.updateComplete;
}

const find = (selector: string) => element.querySelector<HTMLElement>(selector);
const labels = (selector = ".settings-sidebar__item-label, .settings-sidebar__subitem-label") =>
  [...element.querySelectorAll(selector)].map((item) => item.textContent?.trim());
const link = (label: string) =>
  [...element.querySelectorAll<HTMLAnchorElement>(".settings-sidebar__item")].find((item) =>
    item.textContent?.includes(label),
  );
const button = (label: string) =>
  [...element.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);

function field() {
  const search = element.querySelector("cds-search");
  const input = search?.shadowRoot?.querySelector("input");
  if (!search || !input) {
    throw new Error("The search field is missing.");
  }
  return { search, input };
}

async function type(text: string) {
  const { input } = field();
  input.value = text;
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await fixture.whenStable();
}

async function escape() {
  field().input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  );
  await fixture.whenStable();
}

beforeEach(async () => {
  installDialogs({});
  await i18n.setLocale("en");
});
afterEach(() => {
  element.remove();
  TestBed.resetTestingModule();
});

describe("settings sidebar", () => {
  it("lists the pages in their groups, and opens one without loading the document", async () => {
    await mount();
    expect(find("nav")?.getAttribute("aria-label")).toBe("Settings sections");
    const pages = labels();
    expect(pages).toEqual(expect.arrayContaining(["Appearance", "Privacy & security", "About"]));
    expect(pages.indexOf("Updates")).toBe(pages.indexOf("Logs") + 1);
    expect(labels(".settings-sidebar__group-label")).toContain("Connections");
    expect(link("Appearance")?.getAttribute("aria-current")).toBe("page");
    expect(link("Appearance")?.classList).toContain("settings-sidebar__item--active");
    expect(link("Channels")?.hasAttribute("aria-current")).toBe(false);

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link("Channels")?.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(page.navigate).toHaveBeenCalledWith("channels");
    const newTab = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    link("Channels")?.addEventListener("click", () => {}, { once: true });
    link("Channels")?.dispatchEvent(newTab);
    expect(page.navigate).toHaveBeenCalledOnce();
  });

  it("names the page of a setting that the search finds", async () => {
    await mount();
    await type("collapse task progress");
    await waitForSettled(() => expect(labels()).toContain("Chat"));
    const row = link("Chat");
    expect(row?.classList).toContain("settings-sidebar__subitem");
    expect(row?.querySelector(".settings-sidebar__subitem-page")?.textContent).toBe("Appearance");
    expect(row?.querySelector(".settings-sidebar__item-icon svg")).not.toBeNull();
    expect(row?.querySelector(".settings-row__chevron")).toBeNull();
    page.presentation.set("embed-list");
    await fixture.whenStable();
    expect(link("Chat")?.querySelector(".settings-row__chevron")).not.toBeNull();
  });

  it("clears an empty search from its own empty state, and keeps the field", async () => {
    await mount();
    const all = labels();
    const { search, input } = field();
    await type("zzzz");
    await waitForSettled(() =>
      expect(find('.settings-sidebar__empty [role="status"]')?.textContent).toBe(
        "No settings match your search.",
      ),
    );
    expect(labels()).toEqual([]);
    button("Clear settings search")?.click();
    await fixture.whenStable();
    expect(labels()).toEqual(all);
    expect(find(".settings-sidebar__empty")).toBeNull();
    expect(field().search).toBe(search);
    expect(input.value).toBe("");
    expect(document.activeElement).toBe(search);
  });

  it("clears the search with Escape before it leaves the settings", async () => {
    await mount();
    const { search } = field();
    search.focus();
    await type("gateway");
    await escape();
    expect(page.navigation.query()).toBe("");
    expect(page.escape).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(search);
    await escape();
    expect(page.escape).toHaveBeenCalledOnce();
    expect(page.exit).not.toHaveBeenCalled();
    element.querySelector<HTMLElement>(".settings-sidebar__back")?.click();
    expect(page.exit).toHaveBeenCalledOnce();
  });

  it("keeps the focus and the field while the connection changes, and its own scroll shadow", async () => {
    await mount();
    const row = link("Channels");
    row?.focus();
    page.footerStatus.set({ kind: "offline", lastError: null, onRetry: vi.fn() });
    await fixture.whenStable();
    expect(link("Channels")).toBe(row);
    expect(document.activeElement).toBe(row);

    const nav = find(".settings-sidebar__nav")!;
    const search = find(".settings-sidebar__search")!;
    nav.scrollTop = 12;
    nav.dispatchEvent(new Event("scroll"));
    await fixture.whenStable();
    expect(search.classList).toContain("settings-sidebar__search--scrolled");
    nav.scrollTop = 0;
    nav.dispatchEvent(new Event("scroll"));
    await fixture.whenStable();
    expect(search.classList).not.toContain("settings-sidebar__search--scrolled");
  });

  it("shows the names of the current language", async () => {
    await mount();
    i18n.registerTranslation("pt-BR", { routeTitles: { notifications: "Notificacoes" } });
    await i18n.setLocale("pt-BR");
    await waitForSettled(() => expect(labels()).toContain("Notificacoes"));
    await i18n.setLocale("en");
  });

  it.each(["embed-list", "embed-page"] as const)(
    "keeps save recovery, or that of the connection, in the header of %s",
    async (presentation) => {
      const state = saveState({ status: "error", lastError: "permission denied" });
      await mount((host) => {
        host.presentation.set(presentation);
        host.saveState.set(state);
      });
      expect(find(".settings-sidebar")).toBeNull();
      expect(find("h1")?.textContent?.trim()).toBe(
        presentation === "embed-list" ? "Settings" : "Models",
      );
      expect(find(".native-embed-header .settings-save-indicator")?.textContent).toContain(
        "permission denied",
      );
      button("Retry")?.click();
      expect(state.run.retry).toHaveBeenCalledOnce();

      const onRetry = vi.fn();
      page.connection.set({
        kind: "offline",
        lastError: "connection refused?token=settings-secret",
        onRetry,
        announce: true,
      });
      await fixture.whenStable();
      expect(find("openclaw-settings-save-indicator")).toBeNull();
      expect(element.textContent).not.toContain("settings-secret");
      const retry = find(".gateway-status button");
      expect(retry?.getAttribute("aria-label")).toBe("Disconnected — Retry now");
      retry?.click();
      expect(onRetry).toHaveBeenCalledOnce();
    },
  );

  it("keeps the state of the gateway at the bottom of the column, without the save state", async () => {
    await mount((host) => {
      host.saveState.set(saveState({ status: "error", lastError: "permission denied" }));
      host.gatewayVersion.set("1.0.0");
      host.footerStatus.set({
        kind: "suspended",
        lastError: null,
        queuedCount: 2,
        onRetry: vi.fn(),
      });
    });
    expect(find("openclaw-settings-save-indicator")).toBeNull();
    const footer = find(".settings-sidebar__footer");
    expect(footer?.querySelector(".gateway-status--suspended")).not.toBeNull();
    expect(footer?.textContent).toContain("2 queued");
    page.footerStatus.set(null);
    await fixture.whenStable();
    expect(find(".gateway-status")).toBeNull();
  });
});

describe("settings agent selector", () => {
  const trigger = () => find("openclaw-agent-select button") as HTMLButtonElement | null;
  const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  const requested = () =>
    [...new Set(context.agentIdentity.ensure.mock.calls.flatMap(([ids]) => ids))].toSorted();

  it.each(["sidebar", "embed-list", "embed-page"] as const)(
    "uses the shared selection in the %s presentation",
    async (presentation) => {
      await mount((host) => host.presentation.set(presentation));
      expect(element.querySelectorAll("openclaw-agent-select")).toHaveLength(1);
      expect(trigger()?.getAttribute("aria-label")).toContain("Main");
      expect(requested()).toEqual(["main"]);
      trigger()?.click();
      await waitForSettled(() => {
        expect(trigger()?.getAttribute("aria-expanded")).toBe("true");
        expect(requested()).toEqual(["main", "research"]);
      });
      options()
        .find((option) => option.textContent?.includes("Research"))
        ?.click();
      await waitForSettled(() =>
        expect(context.settingsAgentSelection.set).toHaveBeenCalledExactlyOnceWith("research"),
      );
      await waitForSettled(() =>
        expect(trigger()?.getAttribute("aria-label")).toContain("Research"),
      );
      expect(page.navigate).not.toHaveBeenCalled();
    },
  );

  it.each([0, 1])("stays visible but disabled with %i selectable agents", async (count) => {
    const agents = [...AGENTS.slice(0, count), { id: "system", name: "System", kind: "system" }];
    await mount(undefined, createContext(agents, count ? "main" : null));
    expect(trigger()?.disabled).toBe(true);
    expect(page.agents.options()).toHaveLength(count);
  });

  it("lists agents below the one that created them", async () => {
    await mount(
      undefined,
      createContext([
        { id: "main", name: "Main" },
        { id: "orphan", name: "Orphan", creatorAgentId: "deleted" },
        { id: "research", name: "Research", creatorAgentId: "main" },
      ]),
    );
    trigger()?.click();
    await waitForSettled(() => expect(options()).toHaveLength(3));
    expect(options().map((option) => option.dataset["value"])).toEqual([
      "main",
      "research",
      "orphan",
    ]);
    expect(options()[1]?.textContent).toContain("Created by Main");
    expect(options()[2]?.textContent).not.toContain("Created by");
  });
});
