// The workboard, which draws every component that the app lends to plugins. From ui-angular:
//   OPENCLAW_UI_PLUGIN_BUNDLES=<folder> node mock/screens.mjs workboard <output> --path /usage \
//     --component src/app/shared/plugin-host/testing/browser/native-page.ts \
//     --script src/app/shared/plugin-host/testing/browser/workboard.mjs
import assert from "node:assert/strict";
import { installPlugins, isFocused, until } from "./support.mjs";

const now = Date.now();

async function check({ page, gateway, open, shot, expectProblems }) {
  const board = {
    id: "ops",
    name: "Operations",
    createdAt: 1,
    updatedAt: 1,
    total: 1,
    active: 1,
    archived: 0,
    byStatus: { todo: 1 },
  };
  const card = {
    id: "release",
    title: "Review release",
    status: "todo",
    priority: "normal",
    labels: ["release"],
    position: 1000,
    createdAt: now - 60_000,
    updatedAt: now - 30_000,
    agentId: "main",
    metadata: { automation: { boardId: "ops" } },
  };
  gateway.answer("workboard.boards.list", { result: { boards: [board] } });
  gateway.answer("workboard.cards.list", {
    result: { cards: [card], boards: [board], statuses: ["todo", "running", "done"] },
  });
  gateway.answer("workboard.boards.upsert", {
    error: { code: "workboard_error", message: "Board name is reserved" },
  });
  await open("/workboard");
  const tile = page.locator(".workboard-card", { hasText: card.title });
  await tile.waitFor();
  await shot("workboard");
  await tile.click();
  const detail = page.locator(".workboard-detail");
  await detail.waitFor();
  const agent = detail.locator(".workboard-detail__agent-picker .agent-select__trigger").first();
  await agent.waitFor();
  await agent.click();
  await page.getByRole("option").first().waitFor();
  await shot("workboard-card");
  await page.keyboard.press("Escape");
  await until(
    "no list",
    () => page.getByRole("option").count(),
    (count) => count === 0,
  );
  assert.equal(await detail.count(), 1, "Escape closes the list only.");
  await detail.locator(".workboard-detail__close").click();
  await detail.waitFor({ state: "detached" });

  await open("/workboard/ops");
  const title = page.locator(".workboard-page-title", { hasText: "Operations" });
  await title.waitFor();
  await title.hover();
  const edit = page.getByRole("button", { name: "Edit board", exact: true });
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Edit board", exact: true });
  await dialog.waitFor();
  await shot("workboard-dialog");
  expectProblems(/./u);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await dialog.getByRole("alert").getByText("Board name is reserved").waitFor();
  await shot("workboard-dialog-error");
  await dialog.getByRole("button", { name: "Board appearance" }).click();
  const colors = page.getByRole("dialog").locator(".session-menu__colors");
  await colors.waitFor();
  await shot("workboard-appearance");
  const [grid, choice] = await Promise.all([
    colors.boundingBox(),
    colors.locator(".session-menu__color-choice").first().boundingBox(),
  ]);
  assert.ok(grid.width > 300 && choice.height >= 32, "The plugin lays out the colors.");
  // Escape leads back to the board first.
  for (let step = 0; step < 2 && (await page.getByRole("dialog").count()); step += 1) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await until("the focus on the button", () => isFocused(edit), Boolean);
}

export default async function run(tools) {
  await installPlugins(tools, ["workboard"], {
    tabs: [
      {
        pluginId: "workboard",
        id: "workboard",
        label: "Workboard",
        placement: "route:workboard",
        icon: "kanban",
        group: "control",
      },
    ],
    methods: [
      "workboard.boards.list",
      "workboard.boards.upsert",
      "workboard.cards.list",
      "workboard.cards.update",
    ],
  });
  await check(tools);
}
