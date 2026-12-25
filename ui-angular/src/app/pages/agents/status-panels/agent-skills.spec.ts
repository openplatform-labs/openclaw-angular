import type { SkillStatusEntry, SkillStatusReport } from "@ui/api/types.ts";
import { ReportedAgentSkillsResetError } from "@ui/pages/agents/skills.ts";
import { describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import type { AgentsPageView } from "../state/agents-page-state";
import { eventually, openPanel, settle } from "../tools/testing/panel-fixture";
import { AgentSkills } from "./agent-skills";

prepareJsdomForCarbon();

type SwitchHost = HTMLElementTagNameMap["cds-toggle"];

const skill = (name: string, overrides: Partial<SkillStatusEntry> = {}): SkillStatusEntry => ({
  name,
  description: `${name} description`,
  source: "openclaw-managed",
  bundled: false,
  filePath: `/skills/${name}/SKILL.md`,
  baseDir: `/skills/${name}`,
  skillKey: name,
  always: false,
  disabled: false,
  blockedByAllowlist: false,
  blockedByAgentFilter: false,
  eligible: true,
  platformIncompatible: false,
  modelVisible: true,
  userInvocable: true,
  commandVisible: true,
  requirements: { bins: [], anyBins: [], env: [], config: [], os: [] },
  missing: { bins: [], anyBins: [], env: [], config: [], os: [] },
  configChecks: [],
  install: [],
  ...overrides,
});
const report = (...skills: SkillStatusEntry[]): SkillStatusReport => ({
  workspaceDir: "/workspace",
  managedSkillsDir: "/skills",
  skills,
});
const skillConfig = (skills?: string[], defaults?: string[]) => ({
  agents: {
    ...(defaults ? { defaults: { skills: defaults } } : {}),
    entries: { main: skills ? { skills } : {} },
  },
});
const withSkills =
  (agentSkills: Partial<AgentsPageView["agentSkills"]>) => (page: AgentsPageView) => ({
    ...page,
    agentSkills: { ...page.agentSkills, ...agentSkills },
  });

async function openSkills(
  read: () => SkillStatusReport | Promise<SkillStatusReport>,
  options: Partial<Parameters<typeof openPanel>[1]> = {},
) {
  const view = await openPanel(AgentSkills, {
    panel: "skills",
    config: skillConfig(),
    ...options,
    handlers: { "skills.status": read, ...options.handlers },
  });
  const switches = () => view.all<SwitchHost>(".agent-skill-row cds-toggle");
  return {
    ...view,
    rows: () => view.texts(".agent-skill-row .settings-row__title"),
    switches,
    checked: () => switches().map((control) => control.toggled),
    press: async (index: number) => {
      switches()[index]!.shadowRoot!.querySelector("button")!.click();
      await settle();
    },
    alert: () => view.query('app-inline-alert[role="alert"]')?.textContent?.trim() ?? null,
  };
}

describe("the list of skills", () => {
  it("offers Disable all first and Reset second, and counts what is on", async () => {
    const view = await openSkills(() => report(skill("github"), skill("weather")), {
      config: skillConfig(["weather"]),
    });
    expect(
      view.all("app-settings-section-header cds-button").map((entry) => view.text(entry)),
    ).toEqual(["Disable all", expect.stringContaining("Reset")]);
    expect(view.text(view.get(".settings-section__desc"))).toMatch(/ 1\/2$/u);
    expect(view.checked()).toEqual([false, true]);
    expect(view.text()).toContain("This agent uses a custom skill allowlist.");
    expect(view.text(view.row("Filter"))).toContain("2 shown");
  });

  it("tells what a skill needs, and keeps a learned one on", async () => {
    const view = await openSkills(() =>
      report(
        skill("broken", {
          emoji: "🧪",
          eligible: false,
          disabled: true,
          missing: { bins: ["tool"], anyBins: ["claude", "codex"], env: [], config: [], os: [] },
        }),
        skill("learned", { source: "openclaw-workshop" }),
      ),
    );
    const broken = view.text(view.get('[id="agent.skills.broken"]'));
    for (const text of ["broken description", "blocked", "bin:tool", "any of (claude, codex)"]) {
      expect(broken).toContain(text);
    }
    expect(view.query('[id="agent.skills.broken-title"]')?.textContent).toContain("🧪 broken");
    const learned = view.get('[id="agent.skills.learned"]');
    expect(view.text(learned)).toContain("archive in Workshop to hide");
    expect(learned.querySelector<SwitchHost>("cds-toggle")).toMatchObject({
      toggled: true,
      readOnly: true,
    });
  });

  it("writes the list of the agent when a skill is switched", async () => {
    const view = await openSkills(() => report(skill("github"), skill("weather")));
    const [github] = view.switches();
    await view.press(0);
    await eventually(() => expect(view.checked()).toEqual([false, true]));
    expect(view.switches()[0]).toBe(github);
    expect(view.text()).toContain("This agent uses a custom skill allowlist.");
    view.button("Disable all").click();
    await eventually(() => expect(view.checked()).toEqual([false, false]));
  });

  it("refuses a change while another one is stored, without disabling the switches", async () => {
    const onToggle = vi.fn(() => true);
    const view = await openSkills(() => report(skill("github")), {
      adjust: (page) =>
        withSkills({ onToggle })({ ...page, config: { ...page.config, configSaving: true } }),
    });
    expect(view.switches()[0]!.disabled).toBe(false);
    await view.press(0);
    expect(onToggle).not.toHaveBeenCalled();
    expect(view.checked()).toEqual([true]);
    expect(view.button("Disable all").disabled).toBe(true);
  });

  it("disables everything for a reader", async () => {
    const view = await openSkills(() => report(skill("github")), {
      config: skillConfig(["github"]),
      scopes: ["operator.read"],
    });
    expect(view.switches()[0]!.disabled).toBe(true);
    expect(view.button("Disable all").disabled).toBe(true);
  });
});

describe("filtering", () => {
  it("starts with the skills of the workspace and the gateway closed", async () => {
    const view = await openSkills(() =>
      report(skill("bundled", { source: "openclaw-bundled", bundled: true }), skill("installed")),
    );
    const open = view.all<HTMLDetailsElement>("details").map((details) => details.open);
    expect(open.toSorted()).toEqual([false, true]);
    expect(view.rows()).toEqual(["installed"]);
  });

  it("opens the groups with matches, keeps their rows and says when nothing matches", async () => {
    const view = await openSkills(() =>
      report(
        skill("Cafe\u0301 match", { source: "openclaw-bundled", bundled: true }),
        skill("Installed Distractor"),
      ),
    );
    const field = view.get<HTMLElementTagNameMap["cds-search"]>("cds-search");
    view.page.read().agentSkills.onFilterChange("CAFÉ");
    await eventually(() => expect(view.rows()).toEqual(["Cafe\u0301 match"]));
    const row = view.get(".agent-skill-row");
    view.page.read().agentSkills.onFilterChange("Cafe\u0301 match");
    await settle();
    expect(view.get(".agent-skill-row")).toBe(row);
    expect(view.text(view.row("Filter"))).toContain("1 shown");
    view.page.read().agentSkills.onFilterChange("nothing like it");
    await eventually(() => expect(view.text()).toContain("No skills found."));
    expect(view.text()).toContain("0 shown");
    expect(view.all("app-agent-skill-group")).toHaveLength(0);
    view.page.read().agentSkills.onFilterChange("");
    await eventually(() => expect(view.rows()).toEqual(["Installed Distractor"]));
    expect(view.get("cds-search")).toBe(field);
  });

  it("leaves a group open that someone has opened, when a skill in it changes", async () => {
    const view = await openSkills(() =>
      report(skill("bundled", { source: "openclaw-bundled", bundled: true })),
    );
    const details = view.get<HTMLDetailsElement>("details");
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    await eventually(() => expect(view.checked()).toEqual([true]));
    await view.press(0);
    await eventually(() => expect(view.checked()).toEqual([false]));
    expect(details.open).toBe(true);
  });

  it("draws the row that the address names", async () => {
    const view = await openSkills(
      () => report(skill("bundled", { source: "openclaw-bundled", bundled: true })),
      { hash: "#agent.skills.bundled" },
    );
    expect(view.query('[id="agent.skills.bundled"]')).not.toBeNull();
  });
});

describe("reading and resetting", () => {
  it("keeps the rows through a refresh and follows the new report", async () => {
    const next = createDeferred<SkillStatusReport>();
    let reads = 0;
    const view = await openSkills(() =>
      ++reads === 1 ? report(skill("First"), skill("Second")) : next.promise,
    );
    const [first, second] = view.all(".agent-skill-row");
    view.button("Refresh").click();
    await eventually(() => expect(view.button("Refreshing…").disabled).toBe(true));
    expect(view.all(".agent-skill-row")).toEqual([first, second]);
    next.resolve(report(skill("Second"), skill("First", { description: "Updated description" })));
    await eventually(() => expect(view.text()).toContain("Updated description"));
    expect(view.all(".agent-skill-row")).toEqual([second, first]);
    expect(view.button("Refresh").disabled).toBe(false);
  });

  it("tells a list that is missing from an empty one, and tries again", async () => {
    const answers = [createDeferred<SkillStatusReport>(), createDeferred<SkillStatusReport>()];
    let reads = 0;
    const view = await openSkills(() => answers[reads++]!.promise);
    expect(view.query("app-settings-skeleton")).not.toBeNull();
    expect(view.text()).not.toMatch(/No skills found|0 shown/u);
    answers[0]!.reject(new Error("Synthetic skills failure"));
    await eventually(() => expect(view.alert()).toBe("Synthetic skills failure"));
    expect(view.text()).toContain("Load skills for this agent");
    expect(view.text()).not.toMatch(/No skills found|0 shown/u);
    view.button("Refresh").click();
    await eventually(() => expect(view.alert()).toBeNull());
    answers[1]!.resolve(report());
    await eventually(() => expect(view.text()).toContain("No skills found."));
    expect(view.text()).toContain("0 shown");
  });

  it.each([false, true])("rolls a failed reset back (reported: %s)", async (reported) => {
    const answers = [createDeferred<void>(), createDeferred<void>()];
    let resets = 0;
    const onClear = vi.fn(() => answers[resets++]!.promise);
    const view = await openSkills(() => report(skill("github"), skill("weather")), {
      config: skillConfig(["weather"], ["github"]),
      adjust: withSkills({ onClear }),
    });
    const [reset] = view.all("app-settings-section-header cds-button").slice(1);
    expect(view.checked()).toEqual([false, true]);
    reset!.click();
    await eventually(() => expect(view.checked()).toEqual([true, false]));
    expect(view.text()).toContain("inherits the default skill allowlist");
    const message = "Reset was rejected.";
    answers[0]!.reject(reported ? new ReportedAgentSkillsResetError(message) : new Error(message));
    await eventually(() => expect(view.checked()).toEqual([false, true]));
    expect(view.alert()).toBe(reported ? null : message);
    reset!.click();
    await eventually(() => expect(view.checked()).toEqual([true, false]));
    expect(view.alert()).toBeNull();
    expect(onClear.mock.calls).toEqual([["main"], ["main"]]);
    answers[1]!.resolve();
    await settle();
  });

  it("shows the skills of another agent and nothing of the retired read", async () => {
    const retired = createDeferred<SkillStatusReport>();
    const view = await openSkills(() => retired.promise, {
      handlers: {
        "skills.status": (params) =>
          (params as { agentId: string }).agentId === "main"
            ? retired.promise
            : report(skill("Current scope skill")),
      },
    });
    view.gateway.select("writer");
    await eventually(() => expect(view.rows()).toEqual(["Current scope skill"]));
    retired.reject(new Error("Retired scope failure"));
    await settle();
    expect(view.alert()).toBeNull();
    expect(view.rows()).toEqual(["Current scope skill"]);
  });
});
