import { CreationComposer as CreationComposerOwner } from "@ui/pages/new-session/creation-composer.ts";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import {
  prepareJsdomForComposer,
  provideComposerApplication,
} from "../../../chat/composer/shell/testing/composer-page";
import { renderView } from "../../../chat/questions-approvals/testing/view-page";
import { CreationComposer } from "./creation-composer";

prepareJsdomForComposer();
afterEach(resetSubmissionMocks);

async function mount() {
  provideComposerApplication();
  const { context } = createDraftFixture();
  const create = (message: string) => {
    const owner = new CreationComposerOwner(context, "main", false, vi.fn());
    onTestFinished(() => owner.dispose());
    owner.setMessage(message);
    return owner;
  };
  const first = create("first creation");
  const page = await renderView(CreationComposer, { composer: first, openImage: vi.fn() });
  const eventually = (check: () => void) =>
    vi.waitFor(async () => {
      await page.settle();
      check();
    });
  await eventually(() => expect(page.query("textarea")).not.toBeNull());
  return { ...page, create, first, eventually };
}

it("gives another creation another field with its own text", async () => {
  const page = await mount();
  const field = page.get<HTMLTextAreaElement>("textarea");
  expect(field.value).toBe("first creation");
  expect(page.get("section").getAttribute("aria-label")).toBeTruthy();
  const next = page.create("next creation");
  await page.set({ composer: next });
  await page.eventually(() => {
    const replaced = page.get<HTMLTextAreaElement>("textarea");
    expect(replaced).not.toBe(field);
    expect(replaced.value).toBe("next creation");
  });
  const current = page.get<HTMLTextAreaElement>("textarea");
  current.value = "edited next creation";
  next.flushInput?.();
  expect(next.message).toBe("edited next creation");
  expect(page.first.message).toBe("first creation");
});

it("offers the way back when the start failed", async () => {
  const page = await mount();
  const retry = vi.fn();
  page.first.recovery = {
    label: "Try again",
    error: "The device is gone",
    pending: false,
    retry,
  };
  page.first.notify();
  await page.eventually(() =>
    expect(page.get("[role=alert]").textContent).toContain("The device is gone"),
  );
  await page.click(page.button("Try again"));
  expect(retry).toHaveBeenCalledOnce();
});

it("is the composer of a phone where the page says so", async () => {
  const page = await mount();
  expect(page.query('[data-mobile-composer="true"]')).toBeNull();
  await page.set({ mobileComposer: true });
  await page.eventually(() => expect(page.query('[data-mobile-composer="true"]')).not.toBeNull());
});
