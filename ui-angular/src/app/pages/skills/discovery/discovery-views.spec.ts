import type { SkillsLibraryListResult } from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { flush, waitForSettled as waitForState } from "../../agents/state/testing/page-root";
import { libraryEntry } from "../library/testing/library-fixture";
import { buttonIn, findButton, textOf } from "../state/testing/draw";
import {
  createReport,
  createSkill,
  personalLibrary,
  remoteSkill,
  type SkillsHandlers,
} from "../state/testing/skills-page-fixture";
import {
  flip,
  openSkillsPage,
  search,
  toggleIn,
  type OpenSkillsPage,
} from "../state/testing/skills-view";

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

type PageOptions = Partial<Parameters<typeof openSkillsPage>[1]>;
const MANAGED = ["skills.install", "skills.update"];
const pending = () => new Promise<never>(() => undefined);

function open(handlers: SkillsHandlers = {}, options: PageOptions = {}) {
  return openSkillsPage(handlers, { path: "/skills", skills: [], ...options });
}
const card = ({ find }: OpenSkillsPage, id: string) => find<HTMLElement>(`[data-skill-id="${id}"]`);
const cardIds = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLElement>("[data-skill-id]")].map(
    (element) => element.dataset["skillId"],
  );
const emptyText = ({ find }: OpenSkillsPage) => textOf(find("app-settings-empty"));
const alerts = ({ root }: OpenSkillsPage) => [
  ...root.querySelectorAll<HTMLElement>("app-inline-alert[role=alert]"),
];
const add = (element: Element) =>
  element.querySelector<HTMLButtonElement>(".plugin-catalog-card__install");
const link = (element: Element) =>
  element.querySelector<HTMLElement>(".plugin-catalog-card__primary-link");

const clawhub = (slug: string, ownerHandle?: string) =>
  ({
    status: "linked",
    valid: true,
    registry: "https://clawhub.ai",
    slug,
    ownerHandle,
    installedVersion: "1.0.0",
    installedAt: 1,
    originPath: "/tmp/origin",
    lockPath: "/tmp/lock",
  }) as const;

/** Searches at once, as with Enter. */
function submit(view: OpenSkillsPage, text: string): void {
  search(view.root, text);
  view
    .find("app-search-field cds-search")!
    .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  flush();
}

describe("what is empty", () => {
  it.each(["", "calendar"])("is said once the inventory is known (search %j)", async (query) => {
    const library = Promise.withResolvers<SkillsLibraryListResult>();
    const view = open({ "skills.library.list": () => library.promise });
    if (query) {
      submit(view, query);
    }
    await waitForSettled(() => expect(view.page.discovery.read().pending).toBe(false));
    expect(view.find("app-settings-empty")).toBeNull();
    library.resolve(personalLibrary);
    await waitForSettled(() =>
      expect(emptyText(view)).toBe(
        query ? "No skills match your search." : "No skills yet. Search ClawHub to add one.",
      ),
    );
  });

  it("stays open after a failed first inventory, with the results of ClawHub", async () => {
    const reason = "Installed skill inventory unavailable";
    const view = open(
      { "skills.search": () => ({ results: [remoteSkill()] }) },
      { skills: undefined, prepare: ({ publishRoute }) => publishRoute({ error: reason }) },
    );
    await waitForSettled(() => expect(card(view, "remote:@alice/repo")).not.toBeNull());
    expect(alerts(view).map(textOf)).toEqual([reason]);
    submit(view, "nothing");
    expect(view.find("app-settings-empty")).toBeNull();
  });

  it("is told for a category without waiting for the inventory", async () => {
    const research = { slug: "research", label: "Research" };
    const view = open(
      {
        "skills.library.list": pending,
        "skills.categories": () => ({ categories: [research] }),
      },
      { skills: [createSkill()], methods: [...MANAGED, "skills.categories"] },
    );
    const chip = await waitForSettled(() => {
      const found = view.find<HTMLButtonElement>("[data-category=research]");
      expect(found).not.toBeNull();
      return found!;
    });
    chip.click();
    await waitForSettled(() => expect(emptyText(view)).toBe("No skills match your filters."));
    expect(cardIds(view.root)).toEqual([]);
    expect(view.calls("skills.search").at(-1)).toMatchObject({ category: "research" });
  });
});

it("shows the library before the installed skills", async () => {
  const entry = libraryEntry();
  const status = Promise.withResolvers<unknown>();
  const view = open(
    {
      "skills.status": () => status.promise,
      "skills.library.list": () => ({ ...personalLibrary, entries: [entry] }),
    },
    { skills: undefined },
  );
  const shelf = () => textOf(view.find("button.skill-installed-shelf"));
  const route = view.loadRoute("/skills");
  await waitForSettled(() => expect(shelf()).toContain(entry.slug));
  expect(shelf()).not.toContain("Prefetched status");
  status.resolve(
    createReport([createSkill({ skillKey: "prefetched-status", name: "Prefetched status" })]),
  );
  await route;
  await waitForSettled(() => expect(shelf()).toContain("Prefetched status"));
  view.find("button.skill-installed-shelf")!.click();
  await waitForSettled(() =>
    expect(cardIds(view.root)).toEqual([`library:${entry.skillId}`, "local:prefetched-status"]),
  );
  expect(view.calls("skills.status")).toHaveLength(1);
});

describe("categories", () => {
  const section = (view: OpenSkillsPage) =>
    card(view, "remote:@alice/repo")?.closest<HTMLElement>("[data-catalog-section]")?.dataset[
      "catalogSection"
    ];

  it("are optional, and are read again without another search", async () => {
    const research = { slug: "research", label: "Research" };
    const categories = vi
      .fn<() => unknown>()
      .mockImplementationOnce(() => {
        throw new Error("Directory unavailable");
      })
      .mockReturnValue({ categories: [research] });
    const view = open({
      "skills.categories": categories,
      "skills.search": () => ({ results: [{ ...remoteSkill(), categories: ["research"] }] }),
    });
    await waitForSettled(() => expect(section(view)).toBe("clawhub"));
    expect(categories).not.toHaveBeenCalled();
    view.publish({ hello: gatewayHelloForMethods([...MANAGED, "skills.categories"]) });
    await waitForSettled(() =>
      expect(alerts(view).map(textOf).join()).toContain("Directory unavailable"),
    );
    expect(section(view)).toBe("clawhub");
    const searches = view.calls("skills.search").length;
    buttonIn(alerts(view)[0]!, "Retry").click();
    await waitForSettled(() => expect(section(view)).toBe("category-research"));
    expect(view.calls("skills.search")).toHaveLength(searches);
  });

  it("preview their skills in the order of the directory, with a flat remainder", async () => {
    const alpha = { slug: "lab-a", label: "Field work" };
    const beta = { slug: "lab-b", label: "On call" };
    const tagged = Array.from({ length: 6 }, (_, index) => ({
      ...remoteSkill("alice", `row-${index}`, `Row ${index}`),
      categories: index > 0 ? [alpha.slug] : [alpha.slug, beta.slug, beta.slug],
    }));
    const others = [
      remoteSkill("alice", "old"),
      { ...remoteSkill("alice", "unknown"), categories: ["unadvertised"] },
    ];
    const directory = Promise.withResolvers<unknown>();
    const view = open(
      {
        "skills.search": () => ({ results: [...tagged, ...others] }),
        "skills.categories": () => directory.promise,
      },
      { skills: [createSkill()], methods: [...MANAGED, "skills.categories"] },
    );
    await waitForSettled(() => expect(view.page.discovery.read().pending).toBe(false));
    expect(view.find("app-plugin-catalog-skeleton")).not.toBeNull();
    expect(cardIds(view.root)).toEqual([]);
    directory.resolve({ categories: [beta, alpha, { slug: "empty", label: "Empty" }] });
    const sections = () => [...view.root.querySelectorAll<HTMLElement>("[data-catalog-section]")];
    await waitForSettled(() =>
      expect(sections().map((element) => textOf(element.querySelector("h2")))).toEqual([
        "On call",
        "Field work",
        "ClawHub",
      ]),
    );
    const ids = (rows: { installRef: string }[]) =>
      rows.map(({ installRef }) => `remote:${installRef}`);
    expect(sections().map(cardIds)).toEqual([
      ids(tagged.slice(0, 1)),
      ids(tagged.slice(0, 4)),
      ids(others),
    ]);
    expect(findButton(sections()[2]!, "View all")).toBeUndefined();
    const chip = view.find("[data-category=lab-a]")!;
    sections()[1]!
      .querySelector<HTMLElement>(".plugin-catalog-section__view-all, cds-button, button")!
      .click();
    expect(document.activeElement).toBe(chip);
    await waitForSettled(() =>
      expect(view.calls("skills.search").at(-1)).toMatchObject({ category: "lab-a" }),
    );
    expect(view.page.state().clawhubCategory).toEqual(alpha);
  });
});

describe("one search over both", () => {
  it("leaves the focus alone, and offers either a state or adding", async () => {
    const view = open(
      {
        "skills.search": () => ({ results: [remoteSkill("alice", "repo-helper", "Repo Helper")] }),
      },
      { skills: [createSkill()] },
    );
    expect(document.activeElement).toBe(document.body);
    submit(view, "repo");
    await waitForSettled(() =>
      expect(cardIds(view.root)).toEqual(["local:repo-skill", "remote:@alice/repo-helper"]),
    );
    expect(view.root.querySelectorAll("app-search-field")).toHaveLength(1);
    expect(view.root.querySelectorAll("cds-toggle")).toHaveLength(0);
    const local = card(view, "local:repo-skill")!;
    expect(local.querySelector("[role=img]")!.getAttribute("title")).toContain("Ready");
    expect(add(local)).toBeNull();
    view.answers["skills.install"] = () => ({});
    view.answers["skills.status"] = () => createReport([createSkill()]);
    add(card(view, "remote:@alice/repo-helper")!)!.click();
    await waitForSettled(() => expect(view.calls("skills.install")).toHaveLength(1));
    expect(view.calls("skills.install")[0]).toMatchObject({ slug: "@alice/repo-helper" });
    link(local)!.click();
    expect(view.page.pages.open()).toEqual({ kind: "installed", skillKey: "repo-skill" });
  });

  it("starts at once for pasted text", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const view = open();
      await vi.advanceTimersByTimeAsync(0);
      const searches = () => view.calls("skills.search").length;
      const before = searches();
      search(view.root, "calendar");
      await vi.advanceTimersByTimeAsync(0);
      expect(searches()).toBe(before);
      view
        .find("app-search-field cds-search")!
        .dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste", bubbles: true }));
      await vi.advanceTimersByTimeAsync(0);
      expect(searches()).toBe(before + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the cards while the inventory is read again", async () => {
    const view = open({
      "skills.search": () => ({ results: [remoteSkill()] }),
      "skills.status": pending,
    });
    await waitForSettled(() => expect(card(view, "remote:@alice/repo")).not.toBeNull());
    const shown = card(view, "remote:@alice/repo");
    const busy = () => view.find("app-plugin-catalog-grid")!.getAttribute("aria-busy");
    expect(busy()).toBeNull();
    void view.page.inventory.refresh();
    await waitForSettled(() => expect(busy()).toBe("true"));
    expect(card(view, "remote:@alice/repo")).toBe(shown);
    expect(textOf(view.root)).not.toContain("Loading");
  });

  it("shows an installed skill once, but never hides its namesakes", async () => {
    const results = { results: ["alice", "bob"].map((owner) => remoteSkill(owner)) };
    const view = open(
      { "skills.search": () => results },
      { skills: [createSkill({ name: "Local name", clawhub: clawhub("repo", "alice") })] },
    );
    submit(view, "repo");
    await waitForSettled(() =>
      expect(cardIds(view.root)).toEqual(["local:repo-skill", "remote:@bob/repo"]),
    );
    view.report(
      createSkill({
        name: "Repo",
        clawhub: { status: "invalid", valid: false, reason: "Origin does not match" },
      }),
    );
    await waitForSettled(() => expect(cardIds(view.root)).toHaveLength(3));
    expect(view.root.querySelectorAll(".plugin-catalog-card__install")).toHaveLength(2);
  });

  it("keeps the installed skills usable while ClawHub is not there", async () => {
    let failed = true;
    const view = open(
      {
        "skills.search": () => {
          if (failed) {
            throw new Error("Registry unavailable");
          }
          return { results: [remoteSkill()] };
        },
      },
      {
        skills: [
          createSkill({
            eligible: false,
            missing: { bins: ["repo-cli"], anyBins: [], env: [], config: [], os: [] },
          }),
        ],
      },
    );
    submit(view, "repo");
    await waitForSettled(() =>
      expect(alerts(view).map(textOf).join()).toContain("Registry unavailable"),
    );
    expect(cardIds(view.root)).toEqual(["local:repo-skill"]);
    expect(view.find("[role=img]")!.getAttribute("title")).toContain("repo-cli");
    failed = false;
    buttonIn(alerts(view)[0]!, "Retry").click();
    await waitForSettled(() => expect(card(view, "remote:@alice/repo")).not.toBeNull());
    expect(alerts(view)).toEqual([]);
  });

  it("adds a skill from another registry without a page for it", async () => {
    const reference = "skills-sh:openai/skills/pdf";
    const external = { ...remoteSkill("openai", "pdf", "Pdf"), installRef: reference };
    const view = open({
      "skills.search": () => ({
        results: [
          { ...external, installOnly: true, trustState: "not-scanned-by-clawhub" },
          { ...remoteSkill("awspace", "pdf", "Pdf"), summary: "Native PDF integration" },
        ],
      }),
    });
    await waitForSettled(() => expect(cardIds(view.root)).toHaveLength(2));
    const other = card(view, `remote:${reference}`)!;
    const native = card(view, "remote:@awspace/pdf")!;
    expect(link(other)).toBeNull();
    expect(textOf(other)).toContain("Not scanned by ClawHub");
    expect(link(native)!.getAttribute("aria-label")).toBe("Open Pdf details");
    expect(textOf(native.querySelector("h3"))).toBe("Pdf");
    expect(textOf(native.querySelector(".plugin-card-author"))).toBe("@awspace/pdf");
    expect(textOf(native)).toContain("Native PDF integration");
    view.report(createSkill({ clawhub: { ...clawhub("pdf"), requestedReference: reference } }));
    await waitForSettled(() => expect(card(view, "local:repo-skill")).not.toBeNull());
    expect(cardIds(view.root)).toHaveLength(2);
    expect(add(card(view, "local:repo-skill")!)).toBeNull();
    link(native)!.click();
    expect(view.page.pages.open()).toEqual({ kind: "clawhub", ref: "@awspace/pdf" });
  });
});

it("shows the copies of each person, and one card for a library skill that is installed", async () => {
  const mine = libraryEntry({ name: "alice-command" });
  const theirs = libraryEntry({
    skillId: "team-copy",
    name: "bob-command",
    ownerProfileId: "bob",
    ownerLabel: "Bob",
    shared: true,
  });
  const view = open(
    {
      "skills.library.list": () => ({ ...personalLibrary, entries: [mine, theirs] }),
      "skills.library.read": pending,
    },
    {
      skills: [
        createSkill({ name: mine.name, source: "openclaw-library" }),
        createSkill({ skillKey: "other", name: "Other" }),
      ],
    },
  );
  await waitForSettled(() => expect(view.find("button.skill-installed-shelf")).not.toBeNull());
  view.find("button.skill-installed-shelf")!.click();
  await waitForSettled(() =>
    expect(cardIds(view.root)).toEqual([
      `library:${mine.skillId}`,
      "library:team-copy",
      "local:other",
    ]),
  );
  expect(textOf(card(view, `library:${mine.skillId}`))).toContain("Alice");
  const team = card(view, "library:team-copy")!;
  expect(textOf(team)).toContain("Bob");
  link(team)!.click();
  await waitForSettled(() =>
    expect(view.calls("skills.library.read")).toEqual([{ skillId: "team-copy" }]),
  );
});

describe("the page of a skill on ClawHub", () => {
  const path = "/skills/clawhub/@openclaw/github";
  const detail = (patch: Record<string, unknown> = {}, skill: Record<string, unknown> = {}) => ({
    registry: "https://clawhub.ai",
    skill: {
      slug: "github",
      displayName: "GitHub",
      createdAt: 1_700_000_000,
      updatedAt: 1_700_000_100,
      ...skill,
    },
    ...patch,
  });
  const added = createSkill({
    skillKey: "github",
    name: "github",
    clawhub: clawhub("github", "openclaw"),
  });
  const actions = (page: Element) => textOf(page.querySelector(".plugin-catalog-detail__actions"));

  it("adds the skill, and then has its switch", async () => {
    const view = open(
      {
        "skills.detail": () =>
          detail({ card: { status: "available", content: "# GitHub skill card" } }),
        "skills.install": () => ({ message: "Installed" }),
        "skills.status": () => createReport([added]),
        "skills.securityVerdicts": () => ({ items: [] }),
      },
      { path },
    );
    const page = await view.skillPage();
    await waitForSettled(() => expect(findButton(page, "Add GitHub")?.disabled).toBe(false));
    buttonIn(page, "Add GitHub").click();
    await waitForSettled(() => expect(actions(page)).toBe("Enabled"));
    expect(view.calls("skills.install")).toHaveLength(1);
    expect(view.calls("skills.install")[0]).toMatchObject({ slug: "@openclaw/github" });
    view.answers["skills.update"] = () => {
      throw new Error("Could not disable GitHub");
    };
    const toggle = toggleIn(page);
    flip(toggle);
    await waitForSettled(() =>
      expect([...page.querySelectorAll("[role=alert]")].map(textOf).join()).toContain(
        "Could not disable GitHub",
      ),
    );
    expect(view.calls("skills.update")).toEqual([{ skillKey: "github", enabled: false }]);
    expect(textOf(page)).toContain("GitHub skill card");
    expect(await view.skillPage()).toBe(page);
    expect(toggleIn(page)).toBe(toggle);
  });

  it.each([
    { reason: "a failed inventory", action: "Installation status unavailable", error: "Failed" },
    { reason: "a personal library", action: "Import skill", library: personalLibrary },
    {
      reason: "a workspace of others",
      action: "Installation status unavailable",
      library: { ...personalLibrary, defaultTarget: "workspace", canManageWorkspace: false },
    },
  ])("does not tell that it is installed with $reason", async ({ action, error, library }) => {
    const view = open(
      {
        "skills.detail": () => detail(),
        ...(library && { "skills.library.list": () => library }),
      },
      { path, skills: [added], prepare: (mounted) => error && mounted.publishRoute({ error }) },
    );
    const page = await view.skillPage();
    await waitForSettled(() => expect(findButton(page, action)).toBeDefined());
    expect(buttonIn(page, action).disabled).toBe(action !== "Import skill");
    expect(findButton(page, "Installed")).toBeUndefined();
    expect(page.querySelector("cds-toggle")).toBeNull();
  });

  it("follows a new version, and marks what ClawHub vouches for", async () => {
    let version = "1.0.0";
    const view = open(
      {
        "skills.detail": () =>
          detail(
            { latestVersion: { version, createdAt: 1 }, owner: { handle: "openclaw" } },
            { isOfficial: true },
          ),
      },
      { path },
    );
    const page = await view.skillPage();
    const fact = () => textOf(page.querySelector(".plugin-metadata__facts dd"));
    expect(fact()).toBe("1.0.0");
    expect(page.querySelectorAll(".skill-page__byline app-plugin-official-badge")).toHaveLength(1);
    version = "2.0.0";
    view.replaceClient();
    await waitForSettled(() => expect(fact()).toBe("2.0.0"));
    expect(await view.skillPage()).toBe(page);
  });

  it("says why there is no page", async () => {
    let answer = (): unknown => {
      throw new Error("Registry unavailable");
    };
    const view = open({ "skills.detail": () => answer() }, { path });
    const page = await view.skillPage();
    await waitForSettled(() => expect(textOf(page)).toContain("Registry unavailable"));
    expect(page.querySelector(".plugins-settings-breadcrumb__parent")).not.toBeNull();
    answer = () => ({ skill: null });
    view.replaceClient();
    await waitForSettled(() =>
      expect(textOf(view.find(".skill-page__absent [role=status]"))).not.toBe(""),
    );
  });
});
