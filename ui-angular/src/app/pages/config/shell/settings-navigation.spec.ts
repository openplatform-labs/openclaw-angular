import type { SettingsSearchBlock } from "@ui/app-navigation.ts";
import { i18n } from "@ui/i18n/index.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsSidebarEnglish } from "@ui/i18n/locales/en-settings-sidebar.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { settingsNavigationLabelForRoute } from "@ui/lib/settings-navigation.ts";
import { agentRosterOptions } from "./agent-roster-options";
import { settingsNavigationGroups, type SettingsNavigationInput } from "./settings-navigation";

const block = (
  routeId: SettingsSearchBlock["routeId"],
  label: string,
  hash: string,
): SettingsSearchBlock => ({ routeId, label, hash });

const groups = (input: Partial<SettingsNavigationInput> = {}) =>
  settingsNavigationGroups({
    query: "",
    blocks: [],
    canAdmin: true,
    nativeDeviceSettings: null,
    pluginTabs: [],
    ...input,
  });
const labels = (query: string, blocks: SettingsSearchBlock[] = [], canAdmin = true) =>
  groups({ query, blocks, canAdmin }).flatMap(({ items, plugins }) => [
    ...items.flatMap(({ routeId, showPage, blocks: found }) => [
      ...(showPage ? [settingsNavigationLabelForRoute(routeId)] : []),
      ...found.map(({ label }) => label),
    ]),
    ...plugins.map(({ label }) => label),
  ]);

const CONNECTION_PAGES = [
  "Gateway",
  "Channels",
  "Communications",
  "Talk",
  "Devices",
  "Cloud environments",
];

beforeAll(async () => {
  registerEnglishCatalog(registerRouteSubtitlesEnglish);
  registerEnglishCatalog(registerSettingsSidebarEnglish);
  await i18n.setLocale("en");
});

describe("settings navigation", () => {
  it("lists all pages in their groups without a query", () => {
    const all = labels("");
    expect(all).not.toContain("Activity");
    expect(all).toContain("Privacy & security");
    expect(all.indexOf("Updates")).toBe(all.indexOf("Logs") + 1);
    expect(all.indexOf("About")).toBe(all.indexOf("Updates") + 1);
  });

  it("lists plugin tabs with the agents, and finds them by name", () => {
    const pluginTabs = [{ pluginId: "synthetic", id: "board", label: "Synthetic board" }];
    const group = groups({ pluginTabs }).find(({ plugins }) => plugins.length > 0);
    expect(group?.labelKey).toBe("nav.settingsGroupAgents");
    expect(groups({ pluginTabs, query: "synthetic" })).toEqual([
      { key: "search-results", labelKey: null, items: [], plugins: pluginTabs },
    ]);
  });

  it("does not match the middle of a word for a short query", () => {
    expect(labels("cp", [block("connection", "This computer", "#host")])).toEqual([
      "This computer",
    ]);
  });

  it("shows only name matches when a page or section name matches", () => {
    expect(
      labels("mcp", [
        block("appearance", "Language", "#settings-language"),
        block("mcp", "MCP", "#config-section-mcp"),
      ]),
    ).toEqual(["MCP"]);
  });

  it("falls back to description and keyword matches only when no name matches", () => {
    const browser = [block("infrastructure", "Browser", "#config-section-browser")];
    expect(labels("chromium", browser)).toEqual(["Browser"]);
    expect(labels("infrastructure", browser)).toEqual(["Infrastructure"]);
    expect(labels("  ThEmE  ")).toEqual(["Appearance"]);
  });

  it("finds Agent defaults by page name although the navigation does not list it", () => {
    expect(labels("agent defaults")).toEqual(["Agent defaults"]);
  });

  it("excludes admin-only pages and settings for other operators", () => {
    const routes = groups({
      query: "security",
      canAdmin: false,
      blocks: [block("security", "Security policy", "#config-section-security")],
    }).flatMap(({ items }) => items.map(({ routeId }) => routeId));
    expect(routes).not.toContain("security");
    expect(routes).toContain("approvals");
  });

  it("lists a group's pages, after name matches when the query is its exact name", () => {
    expect(labels("connections")).toEqual(CONNECTION_PAGES);
    expect(
      labels("connections", [block("profile", "GitHub connections", "#profile-github")]),
    ).toEqual(["GitHub connections", ...CONNECTION_PAGES]);
  });

  it("lists only title and section names, without repeating a listed page", () => {
    expect(
      labels("agent", [
        block("ai-agents", "Agents", "#config-section-agents"),
        block("profile", "Personal instructions", "#profile-instructions"),
        block("security", "Agent sandbox", "#agent-sandbox"),
        block("security", "Agent sandbox", "#agent-sandbox"),
      ]),
    ).toEqual(["Agents", "Agent defaults", "Agent sandbox"]);
  });

  it("is empty when nothing matches", () => {
    expect(groups({ query: "does-not-exist" })).toEqual([]);
  });
});

describe("agent choices", () => {
  const options = (agents: Parameters<typeof agentRosterOptions>[0]) =>
    agentRosterOptions(agents).map(({ value, label, description }) => ({
      value,
      label,
      description,
    }));

  it("lists created agents after their creator, and keeps dangling and cyclic ones", () => {
    expect(
      options([
        { id: "child", name: "Child", creatorAgentId: "main" },
        { id: "main", name: "Main" },
        { id: "dangling", name: "Dangling", creatorAgentId: "gone" },
        { id: "loop-a", name: "Loop A", creatorAgentId: "loop-b" },
        { id: "loop-b", name: "Loop B", creatorAgentId: "loop-a" },
      ]),
    ).toEqual([
      { value: "main", label: "Main", description: undefined },
      { value: "child", label: "Child", description: "Created by Main" },
      { value: "dangling", label: "Dangling", description: undefined },
      { value: "loop-a", label: "Loop A", description: undefined },
      { value: "loop-b", label: "Loop B", description: "Created by Loop A" },
    ]);
  });

  it("distinguishes creators with the same name", () => {
    expect(
      options([
        { id: "one", name: "Same" },
        { id: "two", name: "Same" },
        { id: "child", name: "Child", creatorAgentId: "two" },
      ]),
    ).toEqual([
      { value: "one", label: "Same", description: "one" },
      { value: "two", label: "Same", description: "two" },
      { value: "child", label: "Child", description: "Created by Same (two)" },
    ]);
  });
});
