import type { SkillsWorkshopListResult } from "@openclaw/gateway-protocol";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it } from "vitest";
import { gateway, list, mount, skill } from "./testing/workshop-fixture";

beforeEach(async () => {
  await i18n.setLocale("en");
});

it.each([undefined, "20260930T010000000Z-patch"])(
  "keeps support-file groups and read targets for version %s",
  async (versionId) => {
    const files = ["SKILL.md", "assets/a.txt", "assets/deep/b.txt", "assets/z.txt", "readme.txt"];
    const currentFiles = versionId ? ["SKILL.md", "current.txt"] : files;
    const library: SkillsWorkshopListResult = {
      ...list,
      skills: [{ ...skill, name: "orchard", files: currentFiles }],
      archived: versionId
        ? [
            {
              name: "orchard",
              live: true,
              versions: [{ id: versionId, action: "patch", createdAtMs: 1 }],
            },
          ]
        : [],
    };
    const request = gateway(
      {
        list: library,
        read: (params) => ({
          content: params.filePath === "SKILL.md" ? "# Orchard" : "Water the trees.",
          files: params.versionId ? files : currentFiles,
        }),
      },
      [],
    );
    const page = await mount(request, { search: "?skill=orchard" });
    await page.eventually(() => expect(page.text(".sw-markdown h1")).toBe("Orchard"));
    if (versionId) {
      await page.click(/^History/);
      await page.click("Compare");
      await page.eventually(() => expect(page.root.querySelector(".sw-diff__same")).not.toBeNull());
    }
    await page.click(/^Files/);
    const current = (name: string) => page.button(name)?.getAttribute("aria-current");
    await page.eventually(() => expect(current("a.txt")).toBe("true"));
    const fileList = page.root.querySelector(".sw-files__list")!;
    expect(
      [...fileList.children].map((entry) => [entry.tagName, entry.textContent.trim()]),
    ).toEqual(
      [
        ["SPAN", "assets"],
        ["UL", "a.txt  z.txt"],
        ["SPAN", "assets/deep"],
        ["UL", "b.txt"],
        ["UL", "readme.txt"],
      ].map(([tag, text]) => [
        tag,
        tag === "UL"
          ? expect.stringMatching(
              new RegExp(`^${text!.replaceAll(".", "\\.").replace("  ", "\\s*")}$`),
            )
          : text,
      ]),
    );
    expect([...fileList.querySelectorAll("button")].map((entry) => entry.title)).toEqual([
      "assets/a.txt",
      "assets/z.txt",
      "assets/deep/b.txt",
      "readme.txt",
    ]);
    const target = { agentId: "research", name: "orchard", ...(versionId ? { versionId } : {}) };
    expect(request).toHaveBeenCalledWith("skills.workshop.read", {
      ...target,
      filePath: "assets/a.txt",
    });
    await page.click("b.txt");
    await page.eventually(() => expect(current("b.txt")).toBe("true"));
    expect(current("a.txt")).toBeNull();
    expect(request).toHaveBeenCalledWith("skills.workshop.read", {
      ...target,
      filePath: "assets/deep/b.txt",
    });
    await page.eventually(() => expect(page.text(".sw-file")).toBe("Water the trees."));
  },
);

it.each([
  { first: "md", next: "txt" },
  { first: "txt", next: "md" },
])(
  "renders the selected .$next file after a pending read from .$first",
  async ({ first, next }) => {
    const initial = `first.${first}`;
    const sibling = `sibling.${first}`;
    const target = `last.${next}`;
    const contents = new Map([
      ["SKILL.md", "# Orchard"],
      [initial, "# Pear"],
      [sibling, "# Plum"],
      [target, "# Fig\n\nRipe fruit."],
    ]);
    const files = [...contents.keys()];
    const held = createDeferred();
    const request = gateway(
      {
        list: { ...list, skills: [{ ...skill, name: "orchard", files }], archived: [] },
        read: async ({ filePath }) => {
          if (filePath === target) {
            await held.promise;
          }
          return { content: contents.get(filePath!), files };
        },
      },
      [],
    );
    const page = await mount(request, { search: "?skill=orchard" });
    const preview = (selector: string) =>
      page.root.querySelector(`.sw-files__content ${selector}`)?.textContent;
    const selector = first === "md" ? "h1" : "pre";
    await page.click(/^Files/);
    await page.eventually(() => expect(preview(selector)).toBe(first === "md" ? "Pear" : "# Pear"));
    await page.click(sibling);
    await page.eventually(() => expect(preview(selector)).toBe(first === "md" ? "Plum" : "# Plum"));

    await page.click(target);
    await page.waitText("Loading…");
    expect(page.button(target)?.getAttribute("aria-current")).toBe("true");
    expect(request).toHaveBeenCalledWith("skills.workshop.read", {
      agentId: "research",
      name: "orchard",
      filePath: target,
    });
    held.resolve();
    await page.waitText("Ripe fruit.");
    if (next === "md") {
      expect(preview("h1")).toBe("Fig");
      expect(preview("p")).toBe("Ripe fruit.");
    } else {
      expect(preview("pre")).toBe("# Fig\n\nRipe fruit.");
    }
  },
);
