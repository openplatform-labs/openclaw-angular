import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it } from "vitest";
import { eventually, openAgentsPage, prepareDom } from "../testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const PATH = "/settings/agents/main/files";
const METHODS = ["agents.files.list", "agents.files.get", "agents.files.set"];
const SCRIPT_METHODS = [
  "templates.scripts.list",
  "templates.scripts.review",
  "templates.scripts.enable",
];

it("shows a script before it can be enabled, and keeps the focus at it", async () => {
  const page = await openAgentsPage({
    path: PATH,
    methods: [...METHODS, ...SCRIPT_METHODS],
    handlers: {
      "templates.scripts.list": () => ({ paths: ["scripts/water.sh", "scripts/seed.sh"] }),
      "templates.scripts.review": (params) => ({
        path: Object(params).path,
        content: "echo water",
        enabled: false,
        reviewToken: "token-1",
      }),
      "templates.scripts.enable": (params) => ({ path: Object(params).path, enabled: true }),
    },
  });
  const row = (path: string) => page.get(`[data-script='${path}']`);
  await eventually(() => row("scripts/water.sh"));
  const press = (path: string, name: string) => {
    const button = [...row(path).querySelectorAll("button")].find(
      (candidate) => candidate.textContent?.trim() === name,
    )!;
    button.focus();
    button.click();
  };
  press("scripts/water.sh", "Review script");
  await eventually(() => expect(row("scripts/water.sh").textContent).toContain("echo water"));
  const content = () => row("scripts/water.sh").querySelector("[role='region']");
  await eventually(() => expect(document.activeElement).toBe(content()));
  expect(row("scripts/seed.sh").textContent).not.toContain("echo water");
  press("scripts/water.sh", "Cancel");
  await eventually(() => expect(content()).toBeNull());
  await eventually(() =>
    expect(document.activeElement).toBe(
      row("scripts/water.sh").querySelector("[data-focus='review']"),
    ),
  );
  press("scripts/water.sh", "Review script");
  await eventually(() => expect(content()).not.toBeNull());
  press("scripts/water.sh", "Turn on script");
  await eventually(() =>
    expect(row("scripts/water.sh").querySelector("[role='status']")?.textContent).toContain("On"),
  );
  expect(page.gateway.calls("templates.scripts.enable")).toEqual([
    { agentId: "main", path: "scripts/water.sh", reviewToken: "token-1" },
  ]);
});

it("says why the scripts could not be listed and reads them again", async () => {
  let fails = true;
  const page = await openAgentsPage({
    path: PATH,
    methods: [...METHODS, ...SCRIPT_METHODS],
    handlers: {
      "templates.scripts.list": () => {
        if (fails) {
          throw new Error("Templates unavailable");
        }
        return { paths: ["scripts/water.sh"] };
      },
    },
  });
  const failure = () => page.query("app-agent-template-scripts [role='alert']");
  await eventually(() =>
    expect(failure()?.textContent).toContain("Couldn’t load optional scripts."),
  );
  fails = false;
  page.button("Retry loading optional scripts").click();
  await eventually(() => page.get("[data-script='scripts/water.sh']"));
  expect(failure()).toBeNull();
});
