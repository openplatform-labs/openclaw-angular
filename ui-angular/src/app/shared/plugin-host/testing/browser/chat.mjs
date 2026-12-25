// The panel of deep-research beside a chat, and plugin settings. From ui-angular:
//   OPENCLAW_UI_PLUGIN_BUNDLES=<folder> node mock/screens.mjs chat <output> \
//     --path /chat/main/project-grouping \
//     --script src/app/shared/plugin-host/testing/browser/chat.mjs
import assert from "node:assert/strict";
import { LATE_RESIZE, runChecks } from "../../../../pages/chat/testing/browser/support.mjs";
import { installPlugins, isFocused, tabTo, until } from "./support.mjs";

const method = (action) => `deep-research.view.v1.${action}`;
const at = Date.parse("2026-01-01T12:00:00Z");
const question = "How do urban trees reduce summer heat?";
const text = `# ${question}\n\nTrees cool streets through shade and evapotranspiration. [S1]`;
const startByte = Buffer.byteLength(text.slice(0, text.indexOf("[S1]")));
// As in ui/src/e2e/deep-research-plugin.e2e.test.ts
const running = {
  version: 1,
  jobId: "a".repeat(64),
  question,
  title: question,
  state: "running",
  phase: "gathering",
  summary: "Gathering evidence (round 1)",
  revision: "running",
  createdAt: at,
  updatedAt: at,
  cancelRequested: false,
  actions: ["cancel"],
  counts: { sources: 1, searches: 2, fetches: 1, modelCalls: 1 },
  sources: [
    {
      id: "S1",
      title: "Urban canopy study",
      url: "https://example.org/canopy",
      provenance: "retrieved-text",
      retrievalStatus: "retained",
      retrievedAt: "2026-01-01T12:00:00Z",
      excerpt: "Trees reduce heat through shade and evapotranspiration.",
    },
  ],
  findings: [],
  gaps: [],
  limitations: [],
  citations: [],
};
const partial = {
  ...running,
  state: "partial",
  phase: "partial",
  summary: "Report ready",
  revision: "partial",
  actions: [],
  report: text,
  citations: [{ sourceId: "S1", startByte, endByte: startByte + 4 }],
  findings: [
    {
      statement: "Trees cool streets through shade and evapotranspiration.",
      support: "model-supported",
      evidence: [{ sourceId: "S1", quote: running.sources[0].excerpt }],
    },
  ],
  gaps: ["Cooling varies by climate and canopy coverage."],
  limitations: ["Model support is fallible and does not establish truth."],
};
const owner = { version: 1, sessionId: "ui-generation", incarnation: "ui-incarnation" };

async function openPanel({ page, pane, phone }) {
  if (phone) {
    await pane
      .getByRole("button", { name: "Panels", exact: true })
      .filter({ visible: true })
      .click();
  } else {
    await pane.locator(".sidebar-region__panels-toggle").click();
  }
  await page.getByRole("button", { name: "Deep research", exact: true }).click();
  const research = page.locator(".deep-research-pane");
  await research.waitFor();
  return research;
}

const checks = {
  async "deep research"(tools) {
    const { page, gateway, openChat, shot, plugins, mode } = tools;
    const { pane } = await openChat();
    let job = running;
    gateway.answer(method("list"), () => ({ result: { ...owner, jobs: [job] } }));
    gateway.answer(method("read"), () => ({ result: { ...owner, job } }));
    const research = await openPanel({ ...tools, pane });
    await research.getByText(running.summary, { exact: true }).waitFor();
    await shot("deep-research-running");

    job = partial;
    gateway.emit("plugin.deep-research.changed", {});
    await research.getByText(partial.summary, { exact: true }).waitFor();
    const report = research.getByRole("button", { name: "Report", exact: true });
    await research.getByRole("button", { name: "Refresh", exact: true }).focus();
    await tabTo(page, report);
    await page.keyboard.press("Enter");
    const citation = research.getByRole("button", { name: "Source S1", exact: true });
    await citation.waitFor();
    await shot("deep-research-report");
    await tabTo(page, citation);
    await page.keyboard.press("Enter");
    const source = research.locator("details").last().locator("summary");
    await until("the focus on the source", () => isFocused(source), Boolean);
    await research.getByRole("button", { name: "Back to citation" }).press("Enter");
    await until("the focus on the citation", () => isFocused(citation), Boolean);

    const color = () => research.evaluate((element) => getComputedStyle(element).color);
    const before = await color();
    await page.emulateMedia({ colorScheme: mode === "light" ? "dark" : "light" });
    await until("other colors", color, (value) => value !== before);
    await page.emulateMedia({ colorScheme: mode });
    await until("the first colors", color, (value) => value === before);

    // The gateway withdraws the plugin while its panel is open.
    plugins.grant([]);
    await research.waitFor({ state: "detached" });
    plugins.grant(["deep-research"]);
    // The panel was open, so it comes back with its plugin.
    await research.getByText(partial.summary, { exact: true }).waitFor();
    assert.deepEqual(await page.locator(".callout.danger").allInnerTexts(), []);
  },
};

export default async function run(tools) {
  tools.expectProblems(LATE_RESIZE);
  tools.expectProblems(/workspace-icon/u);
  const plugins = await installPlugins(tools, ["deep-research"], {
    methods: ["list", "read", "start", "cancel", "resume"].map(method),
  });
  // Each check starts with a gateway that knows no answers.
  const gateway = Object.create(tools.gateway, {
    reset: {
      value() {
        tools.gateway.reset();
        plugins.answer();
      },
    },
  });
  await runChecks(checks, { ...tools, gateway, plugins });
}
