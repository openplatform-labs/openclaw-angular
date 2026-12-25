import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";
import type { AgentsPageView } from "../state/agents-page-state";
import {
  type Adjust,
  eventually,
  openAgentsPage,
  prepareDom,
  settle,
  texts,
} from "../testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const PRIMARY = "openai/gpt-5.4";
const BACKUP = "anthropic/claude-sonnet-4-6";
const NEXT = "google/gemini-3-pro";
const CATALOG = [
  { id: "gpt-5.4", name: "GPT-5.4", provider: "openai" },
  { id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", provider: "anthropic" },
  { id: "gemini-3-pro", name: "Gemini 3 Pro", provider: "google" },
] as const satisfies AgentsPageView["overview"]["modelCatalog"];
const LEVELS = ["off", "low", "high"].map((id) => ({ id, label: id }));

const config = (defaults: Record<string, unknown>, main: Record<string, unknown> = {}) => ({
  agents: { defaults, entries: { main } },
});

/** The overview of the agent `main`, with more known about it than the gateway stand-in tells. */
const withAgent =
  (
    agent: object,
    overview: Partial<AgentsPageView["overview"]> = {},
    changes: Partial<AgentsPageView> = {},
  ): Adjust =>
  (page) => ({
    ...page,
    ...changes,
    overview: { ...page.overview, modelCatalog: CATALOG, ...overview },
    readData: () => {
      const data = page.readData();
      return {
        ...data,
        agentsList: { ...data.agentsList!, agents: [{ id: "main", name: "Main", ...agent }] },
      };
    },
  });

const segments = (row: HTMLElement) =>
  [...row.querySelectorAll("cds-radio-button")].map((radio) => ({
    label: texts([radio])[0],
    value: radio.getAttribute("value"),
  }));
const chosen = (row: HTMLElement) => row.querySelector("cds-radio-button-group")!.value;

describe("where the agent works", () => {
  const known = { workspace: "/work/garden", model: { primary: PRIMARY } };
  const twoSkills = config({ skills: ["github", "weather"] });

  it("shows it in rows that open their panels", async () => {
    const onSelectPanel = vi.fn();
    const page = await openAgentsPage({
      config: twoSkills,
      adjust: withAgent(known, {}, { onSelectPanel }),
    });
    const skills = page.row("Skills filter");
    await eventually(() => expect(skills.textContent).toContain("2 selected"));
    skills.click();
    expect(onSelectPanel).toHaveBeenLastCalledWith("skills");
    const workspace = page.row("Workspace");
    expect(workspace.textContent).toContain("/work/garden");
    workspace.click();
    expect(onSelectPanel).toHaveBeenLastCalledWith("files");
  });

  it("leads nowhere that the reader may not go", async () => {
    const page = await openAgentsPage({
      config: twoSkills,
      without: ["agents.files.get", "skills.status"],
      adjust: withAgent(known),
    });
    expect(page.row("Workspace").tagName).not.toBe("BUTTON");
    expect(page.row("Workspace").textContent).toContain("/work/garden");
    expect(page.row("Skills filter").tagName).not.toBe("BUTTON");
  });

  it("names the runtime only when the agent has one", async () => {
    const page = await openAgentsPage({ adjust: withAgent(known) });
    expect(page.texts(".settings-row__title")).not.toContain("Runtime");
    page.adjust(withAgent({ ...known, agentRuntime: { id: "codex", fallback: "pi" } }));
    expect(page.row("Runtime").textContent).toContain("codex (fallback pi)");
  });
});

describe("the models", () => {
  it("have the rows of the model settings, with the rarer ones folded", async () => {
    const page = await openAgentsPage({ config: config({}), adjust: withAgent({}) });
    const titles = () => page.texts("app-model-settings-rows .settings-row__title");
    expect(titles()).toHaveLength(4);
    page.get("[data-models-more-settings]").click();
    await settle();
    expect(
      titles()
        .slice(4)
        .map((title) => title.replace(/ model.*/u, " model")),
    ).toEqual([
      "Fallback model",
      "Subagent model",
      "Utility model",
      "Utility fallback model",
      "Decision model",
    ]);
    expect(page.findButton("Save")).toBeNull();
    expect(page.gateway.calls("config.patch")).toEqual([]);
  });

  it("save an effort for this agent", async () => {
    const onThinkingDefaultChange = vi.fn();
    const adjust = withAgent(
      { thinkingLevels: LEVELS, thinkingDefault: "high" },
      { onThinkingDefaultChange },
    );
    const page = await openAgentsPage({ config: config({ thinkingDefault: "low" }), adjust });
    const effort = page
      .query("app-model-settings-rows")!
      .querySelectorAll<HTMLElement>(".settings-row")[1]!;
    expect(segments(effort).map(({ label }) => label)).toEqual([
      "Inherit default (High)",
      "Off",
      "Low",
      "High",
    ]);
    expect(chosen(effort)).toBe("");
    effort.querySelector<HTMLElement>("cds-radio-button[value='off']")!.click();
    await settle();
    expect(onThinkingDefaultChange).toHaveBeenLastCalledWith("main", "off");
  });

  it("show the effort that applies, but change nothing until the config is readable", async () => {
    const page = await openAgentsPage({
      without: ["config.get"],
      adjust: (view) => {
        const next = withAgent({ thinkingLevels: LEVELS, thinkingDefault: "high" })(view);
        return { ...next, config: { ...view.config, configForm: null, configSnapshot: null } };
      },
    });
    const group = page.get<HTMLElementTagNameMap["cds-radio-button-group"]>(
      "app-model-settings-rows cds-radio-button-group",
    );
    expect(group.disabled).toBe(true);
    const selected = [...group.querySelectorAll("cds-radio-button")].filter(
      ({ value }) => value === group.value,
    );
    expect(texts(selected)).toEqual(["High"]);
  });

  it("follow the choice of the gateway where it restricts the models", async () => {
    const page = await openAgentsPage({
      config: config({ model: PRIMARY }, { model: BACKUP, thinkingDefault: "high" }),
      adjust: withAgent(
        { model: { primary: BACKUP }, thinkingLevels: LEVELS, thinkingDefault: "high" },
        { modelSelectionPolicy: { restricted: true, defaultModel: NEXT } },
      ),
    });
    expect(page.row("Model").textContent).toContain("Gemini 3 Pro");
    const group = page.get<HTMLElementTagNameMap["cds-radio-button-group"]>(
      "app-model-settings-rows cds-radio-button-group",
    );
    expect(group.value).toBe("high");
    expect(group.disabled).toBe(false);
  });

  it("edit the whole chain of fallbacks", async () => {
    const onModelFallbacksChange = vi.fn();
    const adjust = withAgent({}, { onModelFallbacksChange });
    const page = await openAgentsPage({
      config: config({ model: { primary: PRIMARY, fallbacks: [BACKUP] } }),
      adjust,
    });
    page.get("[data-models-more-settings]").click();
    await settle();
    page.button("Edit fallback chain").click();
    await settle();
    const field = page.get("openclaw-multi-select.agent-fallbacks");
    const chips = () =>
      [...field.querySelectorAll<HTMLElement>(".multi-select__chip")].map((chip) => chip.title);
    expect(chips()).toEqual([BACKUP]);
    field.querySelector("input")!.click();
    await overlaySettled();
    await settle();
    const options = [...field.querySelectorAll<HTMLElement>("[role='option']")];
    expect(options.map((option) => option.dataset["value"])).toEqual([NEXT]);
    options[0]!.click();
    expect(onModelFallbacksChange).toHaveBeenCalledExactlyOnceWith("main", [BACKUP, NEXT]);
    page.adjust((view) => {
      const next = adjust(view);
      return { ...next, access: { ...view.access, canUpdateConfig: false } };
    });
    expect(field.querySelector("input")!.disabled).toBe(true);
  });

  it("choose a model for subagents", async () => {
    const onSubagentModelChange = vi.fn();
    const page = await openAgentsPage({
      config: config({ subagents: { model: PRIMARY } }),
      adjust: withAgent({}, { onSubagentModelChange }),
    });
    page.get("[data-models-more-settings]").click();
    await settle();
    const trigger = page.get("#agent-subagent-model");
    expect(trigger.textContent).toContain(`Inherit default (${PRIMARY})`);
    trigger.click();
    await overlaySettled();
    await settle();
    page.get(`[role='option'][data-value='${NEXT}']`).click();
    expect(onSubagentModelChange).toHaveBeenCalledExactlyOnceWith("main", NEXT);
  });

  it("say that the list of models could not be read again", async () => {
    const page = await openAgentsPage({
      adjust: (view) => {
        const next = withAgent({})(view);
        const chatModelCatalogRead = Promise.reject(new Error("Catalog unavailable"));
        chatModelCatalogRead.catch(() => {});
        return { ...next, readData: () => ({ ...next.readData(), chatModelCatalogRead }) };
      },
    });
    await settle();
    expect(page.text(page.get("app-panel-refresh-status"))).toContain("Catalog unavailable");
  });
});
