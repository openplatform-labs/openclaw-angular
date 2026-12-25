import { By } from "@angular/platform-browser";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HubTabs } from "../../shared/settings-kit/hub-tabs";
import type { AgentsPageView } from "./state/agents-page-state";
import { type Adjust, openAgentsPage, type OpenPage, prepareDom, texts } from "./testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

type PanelAccess = AgentsPageView["access"]["settings"]["panels"];

const withPanels =
  (panels: Partial<PanelAccess>): Adjust =>
  (page) => ({
    ...page,
    access: {
      ...page.access,
      settings: {
        ...page.access.settings,
        panels: { ...page.access.settings.panels, ...panels },
      },
    },
  });
const withConfig =
  (config: Partial<AgentsPageView["config"]>): Adjust =>
  (page) => ({ ...page, config: { ...page.config, ...config } });

const alerts = ({ all }: OpenPage) => texts(all("[role='alert']"));
const tabNames = ({ all }: OpenPage) =>
  all("#agents-tabs > cds-tab").map((tab) => tab.getAttribute("value"));

describe("the panels", () => {
  it("shows the panel of the address below its tab and asks for another one", async () => {
    const onSelectPanel = vi.fn();
    const page = await openAgentsPage({
      path: "/settings/agents/writer/files",
      adjust: (view) => ({ ...view, onSelectPanel }),
    });
    const panel = page.get("#agent-panel");
    expect(panel.getAttribute("aria-labelledby")).toBe("agents-tab-files");
    expect(page.get("#agents-tab-files").getAttribute("value")).toBe("files");
    expect(page.query("app-agent-files")).not.toBeNull();
    page.fixture.debugElement
      .query(By.directive(HubTabs))
      .injector.get<HubTabs<string>>(HubTabs)
      .tabSelect.emit("tools");
    expect(onSelectPanel).toHaveBeenCalledExactlyOnceWith("tools");
  });

  it("leaves out the tabs a reader may not open", async () => {
    const page = await openAgentsPage({ without: ["cron.list", "skills.status"] });
    expect(tabNames(page)).toEqual(["overview", "files", "tools", "channels", "memory"]);
  });

  it("says that a linked panel is not accessible, and selects no tab", async () => {
    const page = await openAgentsPage({
      path: "/settings/agents/main/files",
      without: ["agents.files.list"],
    });
    expect(texts(page.all("#agent-panel [role='status']"))).toEqual([
      "You do not have access to this agent setting. Ask a Gateway operator for access.",
    ]);
    expect(page.get("#agent-panel").getAttribute("aria-labelledby")).toBeNull();
    expect(page.query("app-agent-files")).toBeNull();
  });

  it("waits for the rights and takes the contents away when they are lost", async () => {
    const page = await openAgentsPage();
    expect(page.query("app-agent-overview")).not.toBeNull();
    page.adjust(withPanels({ overview: "pending" }));
    expect(page.query("app-agent-overview")).toBeNull();
    expect(page.query("#agent-panel app-settings-skeleton")).not.toBeNull();
    page.adjust(withPanels({ overview: "denied" }));
    expect(page.query("#agent-panel app-settings-skeleton")).toBeNull();
    expect(page.query("#agent-panel .settings-empty")).not.toBeNull();
  });
});

describe("the agent", () => {
  it.each([
    ["no agent", []],
    ["only the system agent", [{ id: "main", kind: "system" as const }]],
  ])("offers a choice and creation with %s", async (_name, agents) => {
    const onCreateAgent = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({
        ...view,
        onCreateAgent,
        readData: () => {
          const data = view.readData();
          return { ...data, agentsList: { ...data.agentsList!, agents } };
        },
      }),
    });
    expect(page.query("#agent-panel")).toBeNull();
    expect(page.query(".agents-page-menu__trigger")).toBeNull();
    expect(page.text()).toContain("Pick an agent to inspect its workspace and tools.");
    expect(page.row("Agent defaults")).toBeTruthy();
    page.button("New agent").click();
    expect(onCreateAgent).toHaveBeenCalledOnce();
  });

  it("names an agent of the address that does not exist and leads back to the settings", async () => {
    const onOpenAgents = vi.fn();
    const page = await openAgentsPage({
      path: "/settings/agents/nobody",
      adjust: (view) => ({ ...view, onOpenAgents }),
    });
    const link = page.get<HTMLAnchorElement>(".agents-main a");
    expect(texts([link.closest("[role='status']")!])).toEqual([
      "You can’t open settings for “nobody”. Open Agents settings",
    ]);
    expect(link.getAttribute("href")).toBe("/settings/agents");
    expect(page.query("#agent-panel")).toBeNull();
    const plain = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
    expect(onOpenAgents).toHaveBeenCalledOnce();
    // A new tab is the browser's work.
    link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    link.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true, metaKey: true }),
    );
    expect(onOpenAgents).toHaveBeenCalledOnce();
  });

  it("announces that the list of agents could not be read", async () => {
    const page = await openAgentsPage({
      adjust: (view) => ({
        ...view,
        listRead: Promise.resolve({ error: "Agent list unavailable" }),
      }),
    });
    expect(alerts(page)).toEqual(["Agent list unavailable"]);
  });
});

describe("the config", () => {
  const failed = { configFormDirty: true, lastError: "mock validation failure" };

  it("shows its error, but not while it saves and not twice", async () => {
    const page = await openAgentsPage({ adjust: withConfig(failed) });
    expect(alerts(page)).toEqual(["mock validation failure"]);
    page.adjust(withConfig({ ...failed, configSaving: true }));
    expect(alerts(page)).toEqual([]);
    for (const configAutoSaveStatus of ["error", "rejected", "conflict", "deferred"] as const) {
      page.adjust(withConfig({ ...failed, configAutoSaveStatus }));
      expect(alerts(page)).toEqual([]);
    }
    page.adjust(withConfig({ ...failed, lastError: "Config could not be loaded" }));
    expect(alerts(page)).toEqual(["Config could not be loaded"]);
    page.adjust((view) => withPanels({ overview: "denied" })(withConfig(failed)(view)));
    expect(alerts(page)).toEqual([]);
  });

  it("offers to read it again only when nothing was read", async () => {
    const onConfigRetry = vi.fn();
    const without: Adjust = (view) => ({
      ...withConfig({ ...failed, configSnapshot: null })(view),
      onConfigRetry,
    });
    const page = await openAgentsPage({ adjust: without });
    page.button("Retry").click();
    expect(onConfigRetry).toHaveBeenCalledOnce();
    page.adjust((view) => withConfig({ configLoading: true })(without(view)));
    expect(page.button("Retry").disabled).toBe(true);
    page.button("Retry").click();
    expect(onConfigRetry).toHaveBeenCalledOnce();
    page.adjust(withConfig(failed));
    expect(page.findButton("Retry")).toBeNull();
  });

  it("leads to the defaults from the overview only, and only with access to them", async () => {
    const onOpenAgentDefaults = vi.fn();
    const adjust: Adjust = (view) => ({ ...view, onOpenAgentDefaults });
    const page = await openAgentsPage({ adjust });
    const row = page.row("Agent defaults");
    expect(row.id).toBe("agentsPage.defaults");
    row.click();
    expect(onOpenAgentDefaults).toHaveBeenCalledOnce();
    page.adjust((view) => {
      const next = adjust(view);
      const { settings } = view.access;
      return {
        ...next,
        access: {
          ...view.access,
          settings: { ...settings, reads: { ...settings.reads, config: false } },
        },
      };
    });
    expect(page.query("[id='agentsPage.defaults']")).toBeNull();
    page.adjust(adjust);
    await page.visit("/settings/agents/main/files");
    expect(page.query("[id='agentsPage.defaults']")).toBeNull();
  });
});
