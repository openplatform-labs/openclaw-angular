// Every page of the sidebar and of the settings on the real gateway: opened by its address, with a
// picture of each. It fails on error notices of a page, failed requests and refused methods.
//   node docker/testing/pages.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { run, shell } from "./browser.mjs";

export const PAGES = [
  ...["/chat", "/new", "/dashboard", "/dashboards", "/terminal", "/custodian", "/activity"],
  ...["/access", "/meetings", "/apps", "/portals", "/templates", "/memory-import", "/workboard"],
  ...["/worktrees", "/projects", "/sessions", "/systems", "/usage", "/debug", "/logs"],
  ...["/skills", "/skills/workshop", "/plugins", "/automations"],
  ...[
    ...["agents", "channels", "connection", "general", "profile", "communications", "appearance"],
    ...["lobsterdex", "device", "device/permissions", "notifications", "security", "secrets"],
    ...["advanced", "approvals", "roles", "automation", "mcp", "memory", "search", "talk"],
    ...["infrastructure", "labs", "updates", "about", "ai-agents", "model-setup"],
    ...["model-providers", "skills", "plugins", "devices", "cloud-workers"],
  ].map((name) => `/settings/${name}`),
];

/** What a page shows when it could not load or draw something. */
const FAILURE = /couldn[’']t (?:load|read|open)|failed to|something went wrong|unknown method/iu;

/** What the gateway of the container cannot offer, or what only looks like a fault. */
const EXPECTED = {
  // Stored readings came after 2026.12.14.
  "/systems": /doesn[’']t offer stored readings/u,
  "/automations": /^Couldn[’']t check which automations the reset paused/u,
};
const PROBLEMS = {
  // It lists names of events.
  "/debug": /strange text/u,
  // Without a main session. The original UI asks as well.
  "/settings/mcp": /^refused: tools\.effective: .* unknown session key/u,
};

/** Pages that open the list of people beside them, whatever the page before had. */
const PEOPLE = ["/activity", "/access"];

const checks = Object.fromEntries(
  PAGES.map((address) => [
    address,
    async ({ page, open, shot, expectProblems, phone }) => {
      if (PROBLEMS[address]) expectProblems(PROBLEMS[address]);
      await open(address);
      await shot(address.slice(1).replaceAll("/", "_"));
      const text = await shell(page).innerText();
      assert.ok(text.trim().length > 0, "the page is empty");
      const [failure] = text
        .split("\n")
        .filter((line) => FAILURE.test(line) && !EXPECTED[address]?.test(line));
      assert.equal(failure, undefined);
      if (PEOPLE.includes(address) && !phone)
        await page
          .locator(".sidebar-rail [aria-current], .sidebar-rail [aria-pressed=true]")
          .and(page.getByLabel("People", { exact: true }))
          .waitFor();
    },
  ]),
);

if (process.argv[1] === fileURLToPath(import.meta.url)) await run(checks, { shared: true });
