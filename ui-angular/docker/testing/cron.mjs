// An automation on the real gateway: created in the form, run by hand, paused, deleted.
//   node docker/testing/cron.mjs --out <folder> [options of browser.mjs]
import assert from "node:assert/strict";
import { run, until } from "./browser.mjs";

const answerOf = (requests, method) =>
  until(`the answer to ${method}`, () =>
    requests.find((request) => request.method === method && request.answer),
  );

const checks = {
  async "creates, runs, pauses and deletes an automation"(tools) {
    const { page, open, shot, requests, width, mode, expectProblems } = tools;
    // It looks once more at the job that it has just deleted, as the original UI does.
    expectProblems(/^refused: cron\.get: .* cron job not found/u);
    const words = `Say good morning ${width} ${mode}`;
    await open("/automations?new=1");
    await page.locator("#cron-payload-text").fill(words);
    await shot("cron-form");
    await page.locator('[data-test-id="cron-submit"]').click();
    const made = await answerOf(requests, "cron.add");
    assert.ok(!made.answer.error, JSON.stringify(made.answer.error));
    const { id, name } = made.answer.payload;
    await open(`/automations?job=${id}`);
    const main = page.locator("main");
    await main.getByText(name).first().waitFor();
    await shot("cron-job");

    await main
      .getByRole("button", { name: /^Run now/u })
      .first()
      .click();
    const started = await answerOf(requests, "cron.run");
    assert.ok(!started.answer.error, JSON.stringify(started.answer.error));
    await main.locator(".cron-run-entry").first().waitFor({ timeout: 40_000 });
    await until(
      "the result of the run",
      () => main.locator(".cron-run-entry").first().innerText(),
      (text) => /You said|Succeeded|OK|Done/iu.test(text),
      40_000,
    );
    await shot("cron-ran");

    await main.getByRole("switch").first().press("Space");
    const paused = await answerOf(requests, "cron.update");
    assert.equal(paused.answer.payload.enabled, false);
    await shot("cron-paused");
    await main
      .getByRole("button", { name: /more|actions/iu })
      .first()
      .click();
    await page.getByRole("menuitem", { name: /^(?:Delete|Remove)/u }).click();
    await page
      .getByRole("dialog")
      .or(page.getByRole("alertdialog"))
      .last()
      .getByRole("button", { name: /^(?:Delete|Remove)/u })
      .click();
    const removed = await answerOf(requests, "cron.remove");
    assert.ok(!removed.answer.error);
    await until(
      "the job to leave",
      () => page.getByText(name).count(),
      (count) => count === 0,
    );
  },
};

await run(checks, { shared: true });
