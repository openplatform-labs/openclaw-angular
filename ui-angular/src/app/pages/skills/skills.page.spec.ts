import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installDialogDom, openModals } from "../../shared/dialogs/testing/dialog-dom";
import { flush, waitForSettled as waitForState } from "../agents/state/testing/page-root";
import { librarySkill, libraryEntry } from "./library/testing/library-fixture";
import { buttonIn, findButton, textOf } from "./state/testing/draw";
import {
  createReport,
  createSkill,
  personalLibrary,
  remoteSkill,
} from "./state/testing/skills-page-fixture";
import { openSkillsPage, type OpenSkillsPage } from "./state/testing/skills-view";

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
const heading = ({ find }: OpenSkillsPage) => textOf(find("h1"));

describe("discovery", () => {
  it("has the hub around it, and the way to the settings", async () => {
    const view = openSkillsPage({}, { path: "/skills", skills: [createSkill()] });
    await waitForSettled(() => expect(view.find("app-skill-discovery")).not.toBeNull());
    expect(view.connected.map(({ status }) => status())).toEqual([{ kind: "ready" }]);
    const panel = view.find("#plugins-hub-panel")!;
    expect(panel.getAttribute("role")).toBeNull();
    expect(view.find("app-skills-inventory")).toBeNull();
    buttonIn(view.root, "Skill settings").click();
    expect(view.navigate).toHaveBeenLastCalledWith("skill-settings", expect.anything());
  });

  it("is a tab panel inside the native apps", async () => {
    const view = openSkillsPage(
      {},
      { path: "/skills", skills: [], tabs: ["plugins", "skills", "skill-workshop"] },
    );
    await waitForSettled(() => expect(view.find("#plugins-tab-skills")).not.toBeNull());
    const panel = view.find("#plugins-hub-panel")!;
    expect(panel.getAttribute("role")).toBe("tabpanel");
    const tab = document.getElementById(panel.getAttribute("aria-labelledby")!);
    expect(textOf(tab)).toBe("Skills");
    view.find("#plugins-tab-plugins")!.click();
    await waitForSettled(() => expect(view.navigate).toHaveBeenCalledWith("plugins"));
  });

  it("opens a library skill over the catalog", async () => {
    const view = openSkillsPage(
      {
        "skills.library.list": () => ({ ...personalLibrary, entries: [libraryEntry()] }),
        "skills.library.read": () => librarySkill(),
      },
      { path: "/skills", skills: [] },
    );
    await waitForSettled(() => expect(view.find(".skill-installed-shelf")).not.toBeNull());
    view.page.openLibraryEntry(libraryEntry().skillId);
    await waitForSettled(() => expect(openModals()).toHaveLength(1));
    await waitForSettled(() => expect(view.find("[name=library-slug]")).not.toBeNull());
  });

  it("imports from the page of a skill into a personal library", async () => {
    const view = openSkillsPage(
      {
        "skills.library.list": () => personalLibrary,
        "skills.detail": () => ({ skill: { ...remoteSkill(), createdAt: 1, updatedAt: 2 } }),
      },
      { path: "/skills/clawhub/@alice/repo", skills: [], methods: ["skills.library.save"] },
    );
    const page = await view.skillPage();
    await waitForSettled(() => expect(findButton(page, "Import skill")?.disabled).toBe(false));
    buttonIn(page, "Import skill").click();
    await waitForSettled(() => expect(view.find("[name=library-import-slug]")).not.toBeNull());
    expect(view.library.state.importSource).toMatchObject({ slug: "@alice/repo" });
  });
});

describe("the settings", () => {
  it("list the library and the installed skills, and read both again", async () => {
    const view = openSkillsPage(
      { "skills.status": () => createReport([createSkill({ name: "Read again" })]) },
      { path: "/settings/skills", skills: [createSkill()] },
    );
    await waitForSettled(() => expect(view.find(".skill-inventory-row")).not.toBeNull());
    expect(heading(view)).toBe("Skills");
    expect(view.find("app-skill-library")).not.toBeNull();
    expect(view.find("#plugins-hub-panel")).toBeNull();
    const lists = view.calls("skills.library.list").length;
    view.connected[0]!.reload!();
    await waitForSettled(() =>
      expect(textOf(view.find(".skill-inventory-row"))).toContain("Read again"),
    );
    expect(view.calls("skills.library.list")).toHaveLength(lists + 1);
  });

  it("give the focus to the page of a skill, and back to its row", async () => {
    const view = openSkillsPage({}, { path: "/settings/skills", skills: [createSkill()] });
    const row = await waitForSettled(() => {
      const link = view.find<HTMLAnchorElement>(".skill-inventory-row a");
      expect(link).not.toBeNull();
      return link!;
    });
    row.focus();
    row.click();
    const page = await view.skillPage();
    await waitForSettled(() => expect(document.activeElement).toBe(page.querySelector("h1")));
    expect(view.find("app-settings-page-header")).toBeNull();
    expect(view.find(".skills-detail-surface")!.getAttribute("role")).toBe("region");
    page.querySelector<HTMLElement>(".plugins-settings-breadcrumb__parent")!.click();
    await waitForSettled(() => expect(document.activeElement).toBe(row));
    expect(view.find(".skills-detail-surface")).toBeNull();
    expect(view.find("app-settings-page-header")).not.toBeNull();
  });

  it("give the focus back after the outlet has moved it to the main region", async () => {
    const view = openSkillsPage({}, { path: "/settings/skills", skills: [createSkill()] });
    const main = document.createElement("main");
    main.tabIndex = -1;
    view.root.before(main);
    main.append(view.root);
    const row = await waitForSettled(() => {
      const link = view.find(".skill-inventory-row a");
      expect(link).not.toBeNull();
      return link!;
    });
    row.focus();
    row.click();
    await view.skillPage();
    view.page.pages.close();
    flush();
    main.focus();
    await waitForSettled(() => expect(document.activeElement).toBe(row));
    main.remove();
  });

  it("say why the skill of the address is not there", async () => {
    const path = "/settings/skills/unknown";
    const absent = openSkillsPage({}, { path, skills: [createSkill()] });
    expect(textOf(await absent.skillPage())).toContain("Skill not found");
    absent.publishRoute({ error: "Inventory unavailable" });
    absent.fixture.destroy();
    absent.close();
    dom.restore();
    dom = installDialogDom();

    const failed = openSkillsPage(
      {},
      { path, prepare: ({ publishRoute }) => publishRoute({ error: "Inventory unavailable" }) },
    );
    expect(textOf(await failed.skillPage())).toContain("Inventory unavailable");
  });

  it("wait for the inventory before they say anything about a skill", async () => {
    const view = openSkillsPage({}, { path: "/settings/skills/repo-skill" });
    await waitForSettled(() => expect(view.find("app-skill-page-loading")).not.toBeNull());
    expect(view.find(".skill-page__absent")).toBeNull();
    expect(view.find(".plugins-settings-breadcrumb__parent")).not.toBeNull();
    view.report(createSkill());
    const page = await view.skillPage();
    expect(textOf(page.querySelector("h1"))).toBe("Repo Skill");
  });
});
