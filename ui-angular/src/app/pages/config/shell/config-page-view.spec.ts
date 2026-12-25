import type { AgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { CONFIG_PAGE_IDS, type ConfigPageId } from "@ui/pages/config/config-sections.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { configPageIdForRoute, configPageRouteData } from "./config-route";
import {
  loadedConfigContext,
  mountConfigPage,
  type PartialContext,
} from "./testing/config-page-fixture";

const selection = (intentRevision = 0) =>
  // SAFETY: only the revision is read.
  ({ intentRevision }) as unknown as AgentSelectionCapability;
const routeData = (pageId: ConfigPageId, search = "", hash = "") =>
  configPageRouteData(pageId, { pathname: `/settings/${pageId}`, search, hash }, selection());

function mount(pageId: ConfigPageId, search = "", hash = "", members: PartialContext = {}) {
  return mountConfigPage(loadedConfigContext(members), {
    pageId,
    routeData: routeData(pageId, search, hash),
  });
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("localStorage", createStorageMock());
});
afterEach(() => vi.unstubAllGlobals());

describe("config route", () => {
  it("knows the config pages", () => {
    for (const pageId of CONFIG_PAGE_IDS) {
      expect(configPageIdForRoute(pageId)).toBe(pageId);
    }
    expect(configPageIdForRoute("__proto__")).toBeNull();
  });

  it("opens the section of a linked setting", () => {
    const linked = routeData("advanced", "", "#config-setting-logging.level");
    expect(routeData("advanced")).toMatchObject({ section: null, advanced: false });
    if (linked.section !== null) {
      expect(linked.advanced).toBe(true);
    }
    expect(routeData("advanced", "?section=env", "#config-section-logging").section).toBe("env");
  });

  it("notes for Memory which agent choice was current", () => {
    const owner = selection(7);
    const location = { pathname: "/settings/memory", search: "?agent=main", hash: "" };
    expect(configPageRouteData("memory", location, owner).agentSelectionIntent).toEqual({
      owner,
      revision: 7,
    });
    expect(configPageRouteData("talk", location, owner).agentSelectionIntent).toBeUndefined();
  });
});

describe("config page view", () => {
  it.each([
    ["appearance", "Appearance", "https://docs.openclaw.ai/web/control-ui"],
    ["mcp", "MCP", "https://docs.openclaw.ai/tools/mcp"],
    ["security", "Privacy & security", "https://docs.openclaw.ai/gateway/security"],
    ["talk", "Talk", "https://docs.openclaw.ai/nodes/talk"],
    ["communications", "Communications", null],
  ] as const)("heads %s", (pageId, title, learnMoreUrl) => {
    const header = mount(pageId).view.header();
    expect(header).toMatchObject({ title, learnMoreUrl });
    expect(header?.subtitle).not.toMatch(/^(subtitles|configView)\./u);
    expect(header?.subtitle === "").toBe(pageId === "talk");
  });

  it("scopes the embedded editors", () => {
    expect(mount("mcp").view.editor()).toMatchObject({
      activeSection: "mcp",
      embeddedEditor: true,
      navRootLabel: "MCP",
      showModeToggle: false,
      showSectionDocs: false,
    });
    const talk = mount("talk").view.editor();
    expect(talk).toMatchObject({ activeSection: "talk", navRootLabel: "Talk" });
    expect(talk.uiHints["talk.realtime.speakerVoiceId"]?.advanced).toBe(false);
    expect(mount("security").view.editor()).toMatchObject({
      activeSection: null,
      settingsLayout: "stack",
      embeddedEditor: true,
    });
    expect(mount("advanced").view.editor()).toMatchObject({
      settingsLayout: "accordion",
      progressive: true,
    });
    expect(mount("advanced", "", "#config-section-env").view.editor().progressive).toBe(false);
  });

  it("opens the advanced form of a curated section for a matching link", async () => {
    const page = mount("ai-agents", "?section=session");
    expect(page.view.frame()).toEqual({ kind: "session-storage", advancedExpanded: false });
    page.update({
      routeData: routeData("ai-agents", "?section=session", "#config-section-session"),
    });
    await waitForSettled(() => expect(page.view.frame()?.advancedExpanded).toBe(true));

    const capture = mount("communications", "?section=transcripts&advanced=1");
    expect(capture.view.frame()).toEqual({ kind: "meeting-capture", advancedExpanded: true });
    capture.props().onSectionChange("messages");
    flush();
    expect(capture.view.frame()).toBeNull();
  });

  it("offers tool workflows for the tools of agents, locked without write access", () => {
    expect(mount("ai-agents", "?section=tools").view.toolWorkflows()).toMatchObject({
      disabled: true,
      codeMode: { checked: true },
    });
    expect(mount("ai-agents", "?section=session").view.toolWorkflows()).toBeNull();
  });

  it("changes the MCP apps switch through the draft, only when that is allowed", () => {
    const patchForm = vi.fn();
    const context = loadedConfigContext();
    Object.assign(context.runtimeConfig, { patchForm, canSet: true });
    const { view } = mountConfigPage(context, { pageId: "mcp", routeData: routeData("mcp") });
    expect(view.mcpApps()).toMatchObject({ setting: "mcp.apps.enabled", disabled: false });
    view.mcpApps().change(true);
    expect(patchForm).toHaveBeenCalledExactlyOnceWith(["mcp", "apps", "enabled"], true);

    const denied = loadedConfigContext();
    Object.assign(denied.runtimeConfig, { canSet: false });
    const readOnly = mountConfigPage(denied, { pageId: "mcp", routeData: routeData("mcp") });
    expect(readOnly.view.mcpApps().disabled).toBe(true);
  });

  it("starts the history of updates in full for its tab", () => {
    expect(mount("updates", "?tab=history").view.fullHistory()).toBe(true);
    expect(mount("updates").view.fullHistory()).toBe(false);
  });

  it("keeps Open pending when the raw editor is chosen again", async () => {
    const pending = Promise.withResolvers<void>();
    const openFile = vi.fn(() => pending.promise);
    const context = loadedConfigContext();
    Object.assign(context.runtimeConfig, { openFile, canOpenFile: true });
    const { editor } = mountConfigPage(context);
    editor.setFormMode("raw");
    flush();
    const run = editor.run("open");
    expect(editor.raw().open).toEqual({ enabled: false });
    editor.setFormMode("raw");
    await Promise.resolve();
    flush();
    expect(editor.raw().open).toEqual({ enabled: false });
    pending.resolve();
    await run;
    expect(editor.raw().open).toEqual({ enabled: true });
    expect(openFile).toHaveBeenCalledOnce();
  });
});
