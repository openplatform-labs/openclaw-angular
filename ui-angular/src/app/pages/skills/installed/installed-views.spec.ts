import type { ClawHubSkillSecurityVerdict } from "@ui/lib/skills/index.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { flush, waitForSettled as waitForState } from "../../agents/state/testing/page-root";
import { buttonIn, findButton, textOf, type } from "../state/testing/draw";
import { createReport, createSkill, personalLibrary } from "../state/testing/skills-page-fixture";
import {
  choose,
  flip,
  openSkillsPage,
  search,
  toggleIn,
  type OpenSkillsPage,
} from "../state/testing/skills-view";
import type { SkillInstallOption } from "./skill-requirements";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

const waitForSettled = <T>(assertion: () => T) =>
  waitForState(async () => {
    await dom.completeFrames();
    return assertion();
  });

const LIST = "/settings/skills";
const nothing = { anyBins: [], bins: [], env: [], config: [], os: [] };
const rows = ({ root }: OpenSkillsPage) => [
  ...root.querySelectorAll<HTMLElement>(".skill-inventory-row"),
];
const names = (view: OpenSkillsPage) =>
  rows(view).map((row) => textOf(row.querySelector(".skill-inventory-row__name")));

function linkedSkill(ownerHandle?: string) {
  return createSkill({
    skillKey: "agentreceipt",
    name: "AgentReceipt",
    clawhub: {
      status: "linked",
      valid: true,
      registry: "https://clawhub.ai",
      slug: "agentreceipt",
      ownerHandle,
      installedVersion: "1.2.3",
      installedAt: 123,
      originPath: "/tmp/.clawhub/origin.json",
      lockPath: "/tmp/workspace/.clawhub/lock.json",
    },
  });
}

const verdict = (patch: Partial<ClawHubSkillSecurityVerdict> = {}) => ({
  items: [
    {
      registry: "https://clawhub.ai",
      ok: true,
      decision: "pass",
      reasons: [],
      requestedSlug: "agentreceipt",
      requestedVersion: "1.2.3",
      slug: "agentreceipt",
      version: "1.2.3",
      securityStatus: "clean",
      securityPassed: true,
      ...patch,
    } satisfies ClawHubSkillSecurityVerdict,
  ],
});
const suspicious: Partial<ClawHubSkillSecurityVerdict> = {
  ok: false,
  decision: "fail",
  securityStatus: "suspicious",
  securityPassed: false,
  reasons: ["security.suspicious"],
};

describe("the API key", () => {
  it.each([
    { draft: "   ", saves: false },
    { draft: "  sk-test  ", saves: true },
    {
      draft: "sk-test",
      saves: false,
      apiKey: { source: "env", provider: "default", id: "KEY" },
      text: "Set by a SecretRef.",
    },
    { draft: "sk-test", saves: false, failed: true, text: "Couldn't read the config" },
  ])("is replaced only by text over a plain key: $draft $text", async (test) => {
    const { draft, saves, apiKey, failed, text } = test;
    const view = openSkillsPage(
      { "skills.update": () => ({}), "skills.status": () => createReport() },
      {
        path: `${LIST}/repo-skill`,
        skills: [createSkill()],
        config: failed ? null : { skills: { entries: { "repo-skill": { apiKey } } } },
        prepare: ({ runtimeConfig }) => {
          runtimeConfig.state.lastError = failed ? "denied" : null;
        },
      },
    );
    const page = await view.skillPage();
    const field = page.querySelector<HTMLInputElement>("input[type=password]")!;
    const save = buttonIn(page, "Save key");
    expect(field.required).toBe(true);
    expect(field.getAttribute("aria-label")).toBe("API key (OPENAI_API_KEY)");
    expect(field.disabled).toBe(Boolean(text));
    expect(`${field.placeholder} ${textOf(page)}`).toContain(text ?? "");
    type(field, draft);
    expect(save.disabled).toBe(!saves);
    if (failed) {
      buttonIn(page, "Retry").click();
    }
    expect(view.runtimeConfig.refreshDisplay).toHaveBeenCalledTimes(failed ? 1 : 0);
    save.click();
    if (saves) {
      await waitForSettled(() => expect(field.value).toBe(""));
      expect(field.isConnected).toBe(true);
      expect(textOf(page)).not.toContain("sk-test");
    }
    expect(view.calls("skills.update")).toHaveLength(saves ? 1 : 0);
  });
});

describe("the inventory", () => {
  it("tells an empty inventory from a search without a match", async () => {
    const view = openSkillsPage({}, { path: LIST, skills: [] });
    await waitForSettled(() =>
      expect(textOf(view.root)).toContain("No skills yet. Search ClawHub to add one."),
    );
    view.report(createSkill());
    search(view.root, "no-matching-skill");
    await waitForSettled(() => expect(textOf(view.root)).toContain("No skills match your search."));
    expect(textOf(view.root)).not.toContain("No skills yet.");
  });

  it("keeps the groups while a search finds Unicode names, and opens their pages", async () => {
    const view = openSkillsPage(
      {},
      {
        path: LIST,
        skills: [
          createSkill({ skillKey: "inst", name: "Installed Skill", source: "openclaw-managed" }),
          createSkill({ skillKey: "ws", name: "Workspace Skill", source: "openclaw-workspace" }),
          createSkill({ skillKey: "Cafe\u0301-key", name: "Cafe\u0301", bundled: true }),
        ],
      },
    );
    const groups = () => [
      ...view.root.querySelectorAll<HTMLDetailsElement>("details.skills-group"),
    ];
    await waitForSettled(() => expect(groups()).toHaveLength(3));
    expect(groups().every((group) => group.open)).toBe(true);
    const kept = groups().find((group) => textOf(group).includes("Cafe\u0301"))!;
    const row = kept.querySelector(".skill-inventory-row");
    search(view.root, "CAFÉ");
    await waitForSettled(() => expect(groups()).toEqual([kept]));
    expect(kept.querySelector(".skill-inventory-row")).toBe(row);
    const link = kept.querySelector("a")!;
    expect(link.getAttribute("href")).toContain(encodeURIComponent("Cafe\u0301-key"));
    search(view.root, "");
    await waitForSettled(() => expect(groups()).toHaveLength(3));
    // A click on the state or beside the link is meant for the row, unless it is its own target.
    kept.querySelector<HTMLElement>("[role=img]")!.click();
    expect(view.page.pages.open()).toBeNull();
    kept.querySelector<HTMLElement>("app-skill-tile")!.click();
    expect(view.page.pages.open()).toEqual({ kind: "installed", skillKey: "Cafe\u0301-key" });
  });

  it("keeps the state of a row that no longer matches the status, until the next filter", async () => {
    const pass = createSkill({ skillKey: "1password", name: "Café Pass", disabled: true });
    const notes = createSkill({ skillKey: "apple-notes", name: "Café Notes", disabled: true });
    const view = openSkillsPage({}, { path: LIST, skills: [pass, notes] });
    await waitForSettled(() => expect(names(view)).toHaveLength(2));
    choose(view.root, ".skills-toolbar__status", "Disabled 2");
    search(view.root, "Cafe\u0301");
    await waitForSettled(() => expect(names(view).toSorted()).toEqual(["Café Notes", "Café Pass"]));
    view.report({ ...pass, disabled: false }, notes);
    await waitForSettled(() => expect(names(view)).toEqual(["Café Notes"]));
    const status = rows(view)[0]!.querySelector("[role=img]")!;
    expect(status.getAttribute("title")).toContain("Disabled");
  });

  it("counts skills that the agent may not use as needing setup", async () => {
    const view = openSkillsPage(
      {},
      { path: LIST, skills: [createSkill({ blockedByAgentFilter: true })] },
    );
    const labels = () =>
      [...view.root.querySelectorAll(".skills-toolbar__status cds-select-item")].map(textOf);
    await waitForSettled(() => expect(labels()).toContain("Ready 0"));
    expect(labels()).toContain("Needs setup 1");
    choose(view.root, ".skills-toolbar__status", "Ready 0");
    await waitForSettled(() => expect(rows(view)).toHaveLength(0));
    choose(view.root, ".skills-toolbar__status", "Needs setup 1");
    await waitForSettled(() => expect(rows(view)).toHaveLength(1));
    view.page.pages.openInstalled("repo-skill");
    const page = await view.skillPage();
    expect(textOf(page)).toContain("Reason: blocked by agent filter");
    expect(textOf(page.querySelector(".skill-page__byline"))).toContain("Needs setup");
  });

  it("keeps the toolbar and the rows while it is read again", async () => {
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    const status = vi.fn(() => second.promise).mockReturnValueOnce(first.promise);
    const view = openSkillsPage(
      { "skills.status": status },
      { path: LIST, prepare: ({ publishRoute }) => publishRoute({ reportRead: undefined }) },
    );
    const field = view.find("app-search-field")!;
    await waitForSettled(() =>
      expect(view.find("app-skills-inventory app-settings-skeleton")).not.toBeNull(),
    );
    expect(rows(view)).toHaveLength(0);
    view.report(createSkill());
    await waitForSettled(() => expect(rows(view)).toHaveLength(1));
    const [row] = rows(view);
    const refresh = () => buttonIn(view.find(".skills-toolbar")!, "Refresh");
    refresh().click();
    await waitForSettled(() => expect(refresh().getAttribute("aria-busy")).toBe("true"));
    expect(rows(view)).toEqual([row]);
    const answer = createReport([createSkill({ description: "Updated description" })]);
    first.resolve(answer);
    second.resolve(answer);
    await waitForSettled(() => expect(textOf(row)).toContain("Updated description"));
    expect(rows(view)).toEqual([row]);
    expect(view.find("app-search-field")).toBe(field);
    await waitForSettled(() => expect(refresh().getAttribute("aria-busy")).toBeNull());
  });

  it("says offline instead of loading forever", async () => {
    const view = openSkillsPage({}, { path: LIST, connected: false });
    view.publishRoute({ reportRead: undefined });
    await waitForSettled(() =>
      expect(textOf(view.root)).toContain("Not connected to the Gateway."),
    );
    expect(view.find("app-skills-inventory app-settings-skeleton")).toBeNull();
  });
});

describe("the page of an installed skill", () => {
  it("offers only the installer that brings a missing alternative", async () => {
    const installer = (id: string, label: string, bin: string): SkillInstallOption => ({
      id,
      kind: "node",
      label,
      bins: [bin],
    });
    const view = openSkillsPage(
      { "skills.install": () => ({}), "skills.status": () => createReport([]) },
      {
        path: `${LIST}/coding-agent`,
        skills: [
          createSkill({
            skillKey: "coding-agent",
            name: "Coding Agent",
            missing: { ...nothing, anyBins: ["claude", "codex", "opencode"] },
            eligible: false,
            install: [
              installer("node-unrelated", "Install unrelated CLI", "unrelated"),
              installer("node-codex", "Install Codex CLI", "codex"),
            ],
          }),
        ],
      },
    );
    const page = await view.skillPage();
    expect(findButton(page, "Install unrelated CLI")).toBeUndefined();
    expect(textOf(page.querySelector(".skill-requirement"))).toContain("claude / codex / opencode");
    buttonIn(page, "Install Codex CLI").click();
    await waitForSettled(() => expect(view.calls("skills.install")).toHaveLength(1));
    expect(view.calls("skills.install")[0]).toMatchObject({
      name: "Coding Agent",
      installId: "node-codex",
    });
  });

  it("separates updating from installing, and locks everything during a change", async () => {
    const pending = Promise.withResolvers<unknown>();
    const calendar = createSkill({
      skillKey: "calendar",
      name: "Calendar",
      missing: { ...nothing, bins: ["calendar-cli"] },
      install: [
        { id: "calendar-cli", kind: "brew", label: "Install calendar-cli", bins: ["calendar-cli"] },
      ],
    });
    const open = (methods: string[]) =>
      openSkillsPage(
        { "skills.update": () => pending.promise, "skills.status": () => pending.promise },
        { path: `${LIST}/calendar`, skills: [createSkill(), calendar], methods },
      );
    const reader = open(["skills.install"]);
    const readonly = await reader.skillPage();
    expect(toggleIn(readonly).disabled).toBe(true);
    expect(textOf(readonly)).toContain("You need admin access to change this skill.");
    expect(readonly.querySelector<HTMLInputElement>("input[type=password]")!.disabled).toBe(true);
    expect(buttonIn(readonly, "Install calendar-cli").disabled).toBe(false);
    reader.fixture.destroy();
    reader.close();

    dom.restore();
    dom = installDialogDom();
    const view = open(["skills.install", "skills.update"]);
    const page = await view.skillPage();
    type(page.querySelector<HTMLInputElement>("input[type=password]")!, "sk-test");
    expect(buttonIn(page, "Save key").disabled).toBe(false);
    void view.page.toggle("repo-skill", false);
    flush();
    expect(view.calls("skills.update")).toHaveLength(1);
    const controls = [
      buttonIn(view.find(".skills-toolbar")!, "Refresh"),
      toggleIn(page),
      page.querySelector<HTMLInputElement>("input[type=password]")!,
      buttonIn(page, "Install calendar-cli"),
      buttonIn(page, "Save key"),
    ];
    for (const control of controls) {
      expect(control.disabled).toBe(true);
      control.click();
    }
    expect(view.calls("skills.update")).toHaveLength(1);
    expect(view.calls("skills.install")).toHaveLength(0);
    expect(view.root.querySelectorAll(".skill-inventory-row cds-toggle")).toHaveLength(0);
  });

  it("does not blame missing rights while the gateway is away", async () => {
    const view = openSkillsPage({}, { path: `${LIST}/repo-skill`, skills: [createSkill()] });
    const page = await view.skillPage();
    expect(page.querySelector(".skill-page__note")).toBeNull();
    view.publish({ phase: "reconnecting" });
    await waitForSettled(() =>
      expect(textOf(page.querySelector(".skill-page__note"))).toBe("Not connected to the Gateway."),
    );
    expect(toggleIn(page).disabled).toBe(true);
  });

  it("switches at once, keeps the switch while it saves, and goes back when that fails", async () => {
    const pending = Promise.withResolvers<unknown>();
    const view = openSkillsPage(
      { "skills.update": () => pending.promise, "skills.status": () => createReport() },
      { path: `${LIST}/repo-skill`, skills: [createSkill()] },
    );
    const page = await view.skillPage();
    const toggle = toggleIn(page);
    flip(toggle);
    await waitForSettled(() => expect(toggle.toggled).toBe(false));
    expect(textOf(page.querySelector("app-skill-enabled-switch"))).toContain("Disabled");
    expect(toggle.disabled).toBe(false);
    pending.reject(new Error("Synthetic rejected update"));
    await waitForSettled(() => expect(toggle.toggled).toBe(true));
    expect(textOf(page.querySelector("app-inline-alert[role=alert]"))).toBe(
      "Synthetic rejected update",
    );
    expect(toggleIn(page)).toBe(toggle);
  });

  it("leads back to the list", async () => {
    const view = openSkillsPage({}, { path: `${LIST}/repo-skill`, skills: [createSkill()] });
    const page = await view.skillPage();
    expect(view.find(".skills-list-surface")!.hidden).toBe(true);
    const back = page.querySelector<HTMLAnchorElement>(".plugins-settings-breadcrumb__parent")!;
    expect(back.getAttribute("href")).toBe(LIST);
    expect(textOf(back)).toBe("Skills");
    back.click();
    await waitForSettled(() => expect(view.find(".skill-page")).toBeNull());
    expect(view.find(".skills-list-surface")!.hidden).toBe(false);
  });

  it("reads the skill card, says why it is missing, and reads it again", async () => {
    const card = { present: true, path: "/tmp/skill/skill-card.md", sizeBytes: 12 } as const;
    const answers = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let reads = 0;
    const view = openSkillsPage(
      { "skills.skillCard": () => answers[reads++]!.promise },
      { path: `${LIST}/repo-skill`, skills: [createSkill({ skillCard: card })] },
    );
    const page = await view.skillPage();
    await waitForSettled(() => expect(textOf(page)).toContain("Loading skill card"));
    answers[0]!.reject(new Error("Card temporarily unavailable"));
    await waitForSettled(() => expect(textOf(page)).toContain("Card temporarily unavailable"));
    buttonIn(page, "Retry").click();
    await waitForSettled(() => expect(textOf(page)).toContain("Loading skill card"));
    expect(textOf(page)).not.toContain("Card temporarily unavailable");
    answers[1]!.resolve({
      skillKey: "repo-skill",
      content: "# AgentReceipt\n\nLocal **trust** card.",
    });
    await waitForSettled(() =>
      expect(textOf(page.querySelector("app-plugin-readme strong"))).toBe("trust"),
    );
    expect(await view.skillPage()).toBe(page);
    expect(page.querySelector("[role=alert]")).toBeNull();
  });

  it("names files that are missing, and offers to repair them only where that is allowed", async () => {
    const createResult = vi.fn(async () => null);
    const skill = createSkill({
      source: "openclaw-workspace",
      filePath: "/tmp/skill/SKILL.md",
      missingFiles: { count: 3, first: { line: 7, target: "scripts/run.sh" } },
    });
    const view = openSkillsPage(
      {},
      {
        path: `${LIST}/repo-skill`,
        methods: ["skills.update", "sessions.create", "chat.send"],
        sessions: { createResult },
        skills: [skill],
      },
    );
    const page = await view.skillPage();
    const notice = page.querySelector("app-inline-alert[role=status]")!;
    expect(textOf(notice)).toContain("Line 7 of SKILL.md refers to scripts/run.sh");
    expect(textOf(notice)).toContain("Other unresolved references: 2");
    buttonIn(notice, "Fix in chat").click();
    await waitForSettled(() => expect(createResult).toHaveBeenCalledOnce());
    view.report({ ...skill, source: "openclaw-managed" });
    await waitForSettled(() => expect(findButton(page, "Fix in chat")).toBeUndefined());
    expect(textOf(page)).toContain("scripts/run.sh");
  });
});

describe("security verdicts", () => {
  const open = (answer: () => unknown, skill = linkedSkill("openclaw")) =>
    openSkillsPage(
      { "skills.securityVerdicts": answer },
      { path: `${LIST}/agentreceipt`, skills: [skill], methods: ["skills.install"] },
    );
  const security = (page: Element) =>
    page.querySelector<HTMLElement>(".plugin-catalog-detail__security")!;

  it("shows what was found, the report, and where the skill comes from", async () => {
    const view = open(() =>
      verdict({
        ...suspicious,
        requestedOwnerHandle: "openclaw",
        securityAuditUrl: "https://clawhub.ai/openclaw/skills/agentreceipt/security-audit",
      }),
    );
    const page = await view.skillPage();
    await waitForSettled(() => expect(textOf(security(page))).toContain("Review"));
    expect(textOf(security(page))).toContain("security.suspicious");
    const report = page.querySelector('a[href*="security-audit"]')!;
    expect(report.getAttribute("aria-label")).toBe("Full security report");
    expect(textOf(page)).toContain("@openclaw/agentreceipt@1.2.3");
    expect([...page.querySelectorAll("dt")].map(textOf)).toEqual(
      expect.arrayContaining(["Package", "Security check", "Source"]),
    );
  });

  it("keeps the page through missing verdicts, a failed reading and the next one", async () => {
    const answers = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let reads = 0;
    const skill = linkedSkill();
    const view = open(() => answers[Math.min(reads++, 1)]!.promise, skill);
    const page = await view.skillPage();
    const [row] = rows(view);
    const labels = () => [
      textOf(security(page).querySelector(".plugin-catalog-detail__security-verdict")),
      textOf(row!.querySelector(".settings-row__control > app-settings-status")),
    ];
    await waitForSettled(() => expect(labels()).toEqual(["Refreshing…", "Refreshing…"]));
    answers[0]!.reject(new Error("Verdicts temporarily unavailable"));
    await waitForSettled(() => expect(textOf(page)).toContain("Verdicts temporarily unavailable"));
    view.report(skill);
    await waitForSettled(() => expect(labels()).toEqual(["Refreshing…", "Refreshing…"]));
    expect(textOf(page)).not.toContain("Verdicts temporarily unavailable");
    answers[1]!.resolve({ items: [] });
    const unavailable = "Security result unavailable";
    await waitForSettled(() => expect(labels()).toEqual([unavailable, unavailable]));
    expect(rows(view)).toEqual([row]);
    expect(await view.skillPage()).toBe(page);
  });

  it("does not pass an answer that contradicts itself", async () => {
    const view = open(() => verdict({ ok: false }), linkedSkill());
    const page = await view.skillPage();
    await waitForSettled(() =>
      expect(textOf(security(page).querySelector("dd"))).toBe("Security result unavailable"),
    );
    expect(security(page).classList).not.toContain("plugin-catalog-detail__security--pass");
  });

  it("updates the state of a row in place", async () => {
    let answer = verdict();
    const skill = linkedSkill();
    const view = openSkillsPage(
      { "skills.securityVerdicts": () => answer },
      { path: LIST, skills: [skill] },
    );
    const status = () => view.find(".skill-inventory-row .skill-row-status");
    await waitForSettled(() => expect(textOf(rows(view)[0])).toContain("Clean"));
    const kept = status();
    search(view.root, skill.name);
    answer = verdict(suspicious);
    view.report(skill);
    await waitForSettled(() =>
      expect(status()?.getAttribute("aria-label")).toContain("Review · security.suspicious"),
    );
    answer = verdict();
    view.report({ ...skill, eligible: false, missing: { ...nothing, bins: ["fixture-cli"] } });
    await waitForSettled(() =>
      expect(status()?.getAttribute("title")).toContain("Needs setup · bin:fixture-cli"),
    );
    expect(status()).toBe(kept);
  });
});

it("shows no inventory beside a personal library", async () => {
  const view = openSkillsPage(
    { "skills.library.list": () => personalLibrary },
    { path: LIST, skills: [createSkill()] },
  );
  await waitForSettled(() => expect(view.library.state.list).not.toBeNull());
  await waitForSettled(() => expect(view.find("app-skills-inventory")).toBeNull());
  expect(view.find("app-skill-library")).not.toBeNull();
});
