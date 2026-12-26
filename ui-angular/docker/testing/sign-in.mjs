// The ways in: a token, a wrong token, a code that somebody approves on the host, and a deep link.
//   node docker/testing/sign-in.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { openclaw, readToken } from "./gateway.mjs";
import { options, run, settle, shell, signIn, until } from "./browser.mjs";

const checks = {
  async "a wrong token is refused, the right one opens the app"(tools) {
    const { page, enter, shot, expectProblems, refused } = tools;
    expectProblems(/^refused: connect: .*(?:token|unauthorized)/iu);
    await enter("/");
    await page.locator("#login-gate-credential").waitFor();
    await shot("login");
    await signIn(page, { token: "0".repeat(64) });
    await until("the refusal", () => refused.find((text) => /mismatch|token/iu.test(text)));
    await page.locator(".login-gate__failure[data-kind]").first().waitFor();
    await shot("login-wrong-token");
    await signIn(page);
    await shell(page).waitFor();
    await shot("signed-in");
    assert.ok(!page.url().includes(readToken()), "the address does not have the token");
    await page.reload();
    await shell(page).waitFor();
    await settle(page);
    assert.equal(await page.locator("#login-gate-credential").count(), 0, "still signed in");
  },

  async "a code that is approved on the host pairs this browser"({ page, enter, shot }) {
    await enter("/");
    const pair = page.getByRole("button", { name: /^Pair with a code/u });
    if (options.static) {
      // Like the original, the app offers this only on the host of the gateway.
      await page.locator("#login-gate-credential").waitFor();
      assert.equal(await pair.count(), 0);
      return;
    }
    await pair.click();
    await page.locator(".login-gate__browser-pair-get").click();
    const command = await page.locator(".login-gate__command--hero code").innerText();
    await shot("pair-code");
    // What it shows is "openclaw pair <code>".
    openclaw(...command.trim().split(/\s+/u).slice(1), "--yes");
    await shell(page).waitFor({ timeout: 30_000 });
    await shot("paired");
    await page.reload();
    await shell(page).waitFor();
    await settle(page);
    assert.equal(await page.locator("#login-gate-credential").count(), 0, "still signed in");
  },

  async "a deep link survives the login"({ page, enter, shot }) {
    await enter("/usage");
    await signIn(page);
    await shell(page).waitFor();
    await until(
      "the page of the link",
      () => new URL(page.url()).pathname,
      (path) => path === `${options.base}/usage`,
    );
    await shot("deep-link");
  },
};

await run(checks, { signedIn: false });
