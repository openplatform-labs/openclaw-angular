// The list of sessions on the real gateway: rename, pin, archive and restore, search, delete.
//   node docker/testing/sessions.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { run, until } from "./browser.mjs";

const titleOf = ({ width, mode }) => `Listed ${width} ${mode}`;
const rowOf = (page, title) =>
  page.locator("main").getByRole("listitem").filter({ hasText: title }).first();

async function openMenu(page, title) {
  const row = rowOf(page, title);
  await row.waitFor();
  await row.hover();
  await row.getByRole("button", { name: /^Open session menu/u }).click();
}

const answered = (requests, method) =>
  until(`the answer to ${method}`, () =>
    requests.find((request) => request.method === method && request.answer),
  );

const checks = {
  async "renames, pins and archives a session, and brings it back"(tools) {
    const { page, open, shot, requests } = tools;
    const title = titleOf(tools);
    await open("/new");
    const field = page.locator("main textarea").first();
    await field.fill(`first words of ${title}`);
    await field.press("Enter");
    await page.locator(".chat-bubble", { hasText: "You said:" }).waitFor();
    const given = `About: first words of ${title}`;
    await open("/sessions");
    await openMenu(page, given);
    await shot("session-menu");
    await page.getByRole("menuitem", { name: /^Rename/u }).click();
    const input = page.getByRole("textbox", { name: /name|title/iu }).last();
    await input.fill(title);
    await input.press("Enter");
    const renamed = await answered(requests, "sessions.patch");
    assert.ok(!renamed.answer.error);
    await rowOf(page, title).waitFor();
    await shot("session-renamed");

    await openMenu(page, title);
    await page.getByRole("menuitem", { name: "Pin session" }).click();
    await openMenu(page, title);
    await page.getByRole("menuitem", { name: "Unpin session" }).click();

    await openMenu(page, title);
    await page.getByRole("menuitem", { name: "Archive session" }).click();
    await until(
      "the row to leave",
      () => page.locator("main").getByRole("listitem").filter({ hasText: title }).count(),
      (count) => count === 0,
    );
    await shot("session-archived");
    await page.locator("main").getByRole("button", { name: "Archived", exact: true }).click();
    await openMenu(page, title);
    await page.getByRole("menuitem", { name: /^(?:Unarchive|Restore)/u }).click();
    await page.locator("main").getByRole("button", { name: "Active", exact: true }).click();
    await rowOf(page, title).waitFor();
    // The gateway keeps all of it.
    await page.reload();
    await rowOf(page, title).waitFor();
  },

  async "finds a session by its name and a chat by its words"(tools) {
    const { page, open, shot } = tools;
    const title = titleOf(tools);
    await open("/sessions");
    await page.getByPlaceholder("Search sessions…").fill(title);
    await until(
      "one row",
      () => page.locator("main").getByRole("listitem").count(),
      (count) => count === 1,
    );
    await shot("session-search");
    await page.keyboard.press("ControlOrMeta+k");
    const palette = page.getByRole("dialog");
    await palette.locator("textarea, input").first().fill(title);
    const found = palette.getByRole("option").filter({ hasText: title }).first();
    await found.waitFor();
    await shot("palette");
    await found.click();
    await until(
      "the session",
      () => new URL(page.url()).pathname,
      (path) => path.startsWith("/chat/main/listed-"),
    );
    await page.locator(".chat-bubble", { hasText: "You said:" }).waitFor();
  },

  async "deletes a session"(tools) {
    const { page, open, shot } = tools;
    const title = titleOf(tools);
    await open("/sessions");
    await openMenu(page, title);
    await page.getByRole("menuitem", { name: "Advanced" }).click();
    await page.getByRole("menuitem", { name: /^Delete/u }).click();
    const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog")).last();
    await dialog.waitFor();
    await shot("session-delete");
    await dialog.getByRole("button", { name: /^Delete/u }).click();
    await until(
      "the row to leave",
      () => page.locator("main").getByRole("listitem").filter({ hasText: title }).count(),
      (count) => count === 0,
    );
  },
};

await run(checks, { shared: true });
