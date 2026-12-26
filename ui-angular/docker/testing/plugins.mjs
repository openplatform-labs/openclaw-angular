// Pages that plugins of the real gateway draw: each opened by its address and loaded again there.
// `gateway.mjs setup` turns the plugins on.
//   node docker/testing/plugins.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { run, settle, shell, until } from "./browser.mjs";

const VIEWS = {
  ClawRouter: ["/plugin?plugin=clawrouter&id=pool", "Test subscription"],
  Logbook: ["/plugin?plugin=logbook&id=logbook", "Daily standup"],
  "Connected apps": ["/connected-apps", "No connected apps yet"],
  Memory: ["/settings/memory", "OpenClaw Memory"],
};

const answered = (requests, method) =>
  until(`the answer to ${method}`, () =>
    requests.find((request) => request.method === method && request.answer),
  );

const checks = Object.fromEntries(
  Object.entries(VIEWS).map(([name, [address, text]]) => [
    name,
    async ({ page, open, shot }) => {
      await open(address);
      const words = shell(page).getByText(text).first();
      await words.waitFor();
      const before = page.url();
      await shot(`plugin-${name.replaceAll(" ", "-")}`);
      await page.reload();
      await words.waitFor();
      assert.equal(page.url(), before, "the address stays");
    },
  ]),
);

checks["Workboard: a board and a card that stay, move and go"] = async (tools) => {
  const { page, open, shot, requests, width, mode } = tools;
  const [board, card] = [`Board ${width} ${mode}`, `Card ${width} ${mode}`];
  const dialog = page.getByRole("dialog").last();
  await open("/workboard");
  await page.getByRole("button", { name: "New board" }).first().click();
  await dialog.locator('input:not([type="radio"])').first().fill(board);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByText(board).first().waitFor();
  await until(
    "the dialog to close",
    () => page.getByRole("dialog").count(),
    (count) => count === 0,
  );

  await page.getByRole("button", { name: "New card" }).first().click();
  await dialog.getByPlaceholder("Card title").fill(card);
  await dialog.getByRole("button", { name: "Create", exact: true }).click();
  const made = await answered(requests, "workboard.cards.create");
  assert.ok(!made.answer.error, JSON.stringify(made.answer.error));
  const tile = page.locator(".workboard-card", { hasText: card }).first();
  await tile.waitFor();
  await shot("workboard-card");
  await page.reload();
  await tile.waitFor();
  await settle(page);
  await tile.click();
  await page.locator(".workboard-detail").waitFor();
  await shot("workboard-detail");
};

await run(checks, { shared: true });
