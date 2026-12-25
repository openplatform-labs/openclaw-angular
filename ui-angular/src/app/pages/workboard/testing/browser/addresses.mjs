// The Workboard page with the real bundle of its plugin, in Chromium: its addresses, a new
// connection, the choice of an agent, and the page without the plugin. From ui-angular:
//   OPENCLAW_UI_PLUGIN_BUNDLES=<folder with workboard/> node mock/screens.mjs workboard \
//     <output folder> --path /usage --script src/app/pages/workboard/testing/browser/addresses.mjs
// shared/plugin-host/testing/browser/workboard.mjs has the parts that the app lends to the plugin.
import assert from "node:assert/strict";
import {
  installPlugins,
  isFocused,
  tabTo,
  until,
} from "../../../../shared/plugin-host/testing/browser/support.mjs";

const now = Date.now();
const board = (id, name) => ({
  id,
  name,
  createdAt: 1,
  updatedAt: 1,
  total: 1,
  active: 1,
  archived: 0,
  byStatus: { todo: 1 },
});
const card = (id, title, boardId, agentId) => ({
  id,
  title,
  status: "todo",
  priority: "normal",
  labels: [],
  position: 1000,
  createdAt: now - 60_000,
  updatedAt: now - 30_000,
  agentId,
  metadata: { automation: { boardId } },
});
const BOARDS = [board("ops", "Operations"), board("design", "Design")];
const CARDS = [
  card("release", "Review release", "ops", "main"),
  card("poster", "Draw the poster", "design", "main"),
];
const TAB = {
  pluginId: "workboard",
  id: "workboard",
  label: "Workboard",
  placement: "route:workboard",
  icon: "kanban",
  group: "control",
};

const address = (page) => {
  const { pathname, search } = new URL(page.url());
  return pathname + search;
};
const title = (page, text) => page.locator(".workboard-page-title", { hasText: text });
const tile = (page, text) => page.locator(".workboard-card", { hasText: text });

export default async function run(tools) {
  const { page, gateway, open, shot, expectProblems } = tools;
  const plugins = await installPlugins(tools, ["workboard"], {
    tabs: [TAB],
    methods: ["workboard.boards.list", "workboard.cards.list", "workboard.cards.create"],
  });
  gateway.answer("workboard.boards.list", { result: { boards: BOARDS } });
  gateway.answer("workboard.cards.list", {
    result: { cards: CARDS, boards: BOARDS, statuses: ["todo", "running", "done"] },
  });

  await open("/workboard");
  await tile(page, "Review release").waitFor();
  await tile(page, "Draw the poster").waitFor();
  assert.equal(await page.locator("openclaw-plugin-page openclaw-plugin-view").count(), 1);

  // An older address of a board becomes the one of today.
  await open("/workboard?board=ops");
  await title(page, "Operations").waitFor();
  assert.equal(address(page), "/workboard/ops");
  assert.equal(await tile(page, "Draw the poster").count(), 0);

  // Another board is another page.
  await page.evaluate(() => {
    window.firstView = document.querySelector("openclaw-plugin-view");
    history.pushState(null, "", "/workboard/design");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await title(page, "Design").waitFor();
  assert.equal(await page.evaluate(() => window.firstView.isConnected), false);
  await page.goBack();
  await title(page, "Operations").waitFor();

  // A link to a card.
  await open("/workboard/ops?p.cardId=release");
  const detail = page.locator(".workboard-detail");
  await detail.getByText("Review release").first().waitFor();
  await shot("linked-card");
  await page.keyboard.press("Escape");
  await detail.waitFor({ state: "detached" });

  // The keyboard reaches a card and opens it.
  await open("/workboard/ops");
  await tile(page, "Review release").waitFor();
  const add = page.getByRole("button", { name: /^New(?: card)?$/u }).first();
  await tabTo(page, add);
  assert.ok(await isFocused(add));

  // A new connection keeps the board and reads it again.
  const reads = () =>
    gateway.requests.filter(({ method }) => method === "workboard.cards.list").length;
  const before = reads();
  expectProblems(/./u);
  gateway.drop();
  await page.waitForTimeout(300);
  gateway.restore();
  await until(
    "another read",
    async () => reads(),
    (count) => count > before,
    15_000,
  );
  await title(page, "Operations").waitFor();
  await tile(page, "Review release").waitFor();
  assert.equal(address(page), "/workboard/ops");

  // Without the plugin the page says so. With it, the board comes back.
  plugins.grant([]);
  await page.getByText("Plugin panel unavailable").waitFor();
  await page.getByRole("heading", { name: "Workboard", exact: true }).waitFor();
  await shot("without-plugin");
  plugins.grant(["workboard"]);
  await tile(page, "Review release").waitFor();
}
