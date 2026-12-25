// Who may only read gets no terminal, and is told so:
//   node mock/screens.mjs terminal <output folder> --path /terminal --scopes operator.read \
//     --component src/app/docks/terminal/testing/browser/fixture.page.ts \
//     --script src/app/docks/terminal/testing/browser/access.mjs
import assert from "node:assert/strict";
import { requestsOf } from "./support.mjs";

export default async function run({ page, gateway, open, shot }) {
  gateway.configure({ terminalEnabled: true });
  await open("/terminal");
  await page.getByText("The terminal is unavailable.", { exact: true }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("openclaw:terminal-toggle")));
  await page.waitForTimeout(500);
  assert.equal(await page.locator("canvas").count(), 0);
  for (const method of ["terminal.open", "terminal.list", "terminal.attach"])
    assert.equal(requestsOf(gateway, method).length, 0, method);
  await shot("read-only");
}
