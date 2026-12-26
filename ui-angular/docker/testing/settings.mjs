// A setting of the gateway and one of the person, both read back after a reload.
//   node docker/testing/settings.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { openclaw } from "./gateway.mjs";
import { run, settle, shell, until } from "./browser.mjs";

const KEY = "messages.responsePrefix";
const stored = () => {
  try {
    return JSON.parse(openclaw("config", "get", KEY, "--json"));
  } catch {
    return undefined;
  }
};

const checks = {
  async "a setting of the gateway"({ page, open, shot, width, mode }) {
    const value = `[${width} ${mode}]`;
    await open("/settings/communications");
    const field = page.getByRole("textbox", { name: "Outbound response prefix" });
    await field.fill(value);
    await until("the saved configuration", stored, (text) => text === value, 30_000);
    await shot("setting-saved");
    await page.reload();
    await field.waitFor();
    await until(
      "the value in the form",
      () => field.inputValue(),
      (text) => text === value,
    );
    await field.fill("");
    await until("the empty setting", stored, (text) => !text, 30_000);
  },

  async "a setting of the person, on every device"({ page, open, shot, mode, expectProblems }) {
    expectProblems(/: drawn in "/u);
    await open("/settings/appearance");
    const dark = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
    // "System" ends it, or all other scripts would get the last color.
    for (const name of ["Dark", "Light", "System"]) {
      const expected = name === "System" ? mode : name.toLowerCase();
      const choice = shell(page)
        .getByRole("radio", { name, exact: true })
        .or(shell(page).getByRole("button", { name, exact: true }));
      await choice.first().click({ force: true });
      await until(name, dark, (text) => text.includes(expected));
      await page.reload();
      await shell(page).waitFor();
      await settle(page);
      assert.match(await dark(), new RegExp(expected, "u"));
      await shot(`appearance-${name}`);
    }
  },
};

await run(checks, { shared: true });
