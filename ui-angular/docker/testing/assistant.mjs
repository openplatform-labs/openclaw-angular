// The panel of the Home agent beside a page, on the real gateway: it opens, answers, closes,
// and shows the same conversation again after a reload.
//   node docker/testing/assistant.mjs --out <folder> [options of browser.mjs]
import { answerBelow, run } from "./browser.mjs";

const panelOf = (page) => page.locator("section.assistant-panel");

/**
 * The button is in the sidebar, which a phone shows only when asked. There the sidebar stays over the
 * panel until it is closed, as in the original UI.
 */
async function openPanel(page) {
  const buttons = page.getByRole("button", { name: "Talk to your Home agent" });
  const visible = buttons.filter({ visible: true });
  const expand = page.getByRole("button", { name: "Expand sidebar" }).filter({ visible: true });
  await visible.or(expand).first().waitFor();
  const drawer = (await visible.count()) === 0;
  if (drawer) await expand.first().click();
  await visible.first().click();
  if (drawer) await page.keyboard.press("Escape");
  const panel = panelOf(page);
  await panel.locator("textarea").first().waitFor({ timeout: 30_000 });
  return panel;
}

const checks = {
  async "answers beside a page"({ page, open, shot, width, mode }) {
    await open("/usage");
    let panel = await openPanel(page);
    await shot("assistant");
    const words = `Home ${width} ${mode} ${Date.now()}`;
    const field = panel.locator("textarea").first();
    await field.fill(words);
    await field.press("Enter");
    await answerBelow(panel, words);
    await shot("assistant-answered");

    await panel.getByRole("button", { name: "Close assistant sidebar" }).click();
    await panel.waitFor({ state: "hidden" });
    await page.reload();
    await page.locator("main.content").first().waitFor();
    panel = panelOf(page);
    if (!(await panel.isVisible())) panel = await openPanel(page);
    await answerBelow(panel, words);
  },
};

await run(checks);
