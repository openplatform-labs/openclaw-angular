import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { createUsageLimit } from "../session-features";
import { ChatGPTUsageLimit } from "./chatgpt-usage-limit";

const writeText = vi.fn();
let dom: ReturnType<typeof installDialogDom>;

beforeEach(() => {
  dom = installDialogDom();
  writeText.mockReset();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
});
afterEach(() => dom.restore());

async function showLimit(plan: "business" | "consumer", open = true) {
  const summary = "Usage limit reached";
  const run = signal("run-1");
  const presented = signal(open);
  const limit = createUsageLimit(
    signal({
      sessionKey: "agent:main:main",
      error: { kind: `chatgpt_${plan}_usage_limit` as const, runId: run(), summary },
    }),
  );
  const fixture = TestBed.createComponent(ChatGPTUsageLimit);
  document.body.append(fixture.nativeElement);
  const sync = async () => {
    fixture.componentRef.setInput("limit", limit);
    fixture.componentRef.setInput("open", presented() && limit.open());
    await fixture.whenStable();
    await dom.completeFrames();
  };
  await sync();
  const root: HTMLElement = fixture.nativeElement;
  return {
    root,
    limit,
    presented,
    sync,
    dialog: () => root.querySelector("dialog"),
    button: (name: string) =>
      [...root.querySelectorAll("button")].find(
        (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
      ),
  };
}

it("copies the request for the admin only when asked, and shows it when that fails", async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  writeText.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { root, button, sync } = await showLimit("business");
  const request =
    "I’ve reached the limit for using my ChatGPT plan in OpenClaw. Could you increase our workspace’s usage limits so I can continue?\n\nGo to admin.openai.com → Workspace → Usage limits. Thank you!";
  expect(writeText).not.toHaveBeenCalled();
  expect(root.querySelector("a")).toBeNull();
  const copy = button("Copy request for admin");
  copy?.click();
  await sync();
  expect(copy?.disabled).toBe(true);
  first.resolve();
  await vi.waitFor(async () => {
    await sync();
    expect(root.querySelector('[role="status"]')?.textContent).toBe(
      "Request copied. Send it to your workspace admin.",
    );
  });
  expect(writeText).toHaveBeenCalledExactlyOnceWith(request);
  expect(copy?.disabled).toBe(false);

  copy?.click();
  await sync();
  expect(copy?.disabled).toBe(true);
  expect(root.textContent).not.toContain("Request copied.");
  second.reject(new Error("Clipboard denied"));
  await vi.waitFor(async () => {
    await sync();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      "Couldn't copy the request.",
    );
  });
  expect(root.textContent).not.toContain("Request copied.");
  expect(root.querySelector("blockquote")?.textContent).toBe(request);
  expect(copy?.disabled).toBe(false);
});

it("directs consumers to ChatGPT usage settings without a request", async () => {
  const { root, button } = await showLimit("consumer");
  const link = root.querySelector("a");
  expect(link?.textContent?.trim()).toBe("Manage usage");
  expect(link?.href).toBe("https://chatgpt.com/settings/usage");
  expect(link?.target).toBe("_blank");
  expect(link?.rel).toBe("noreferrer");
  expect(root.textContent).toContain("Review your usage settings in ChatGPT.");
  expect(button("Copy request for admin")).toBeUndefined();
});

it("opens with its conversation, and stays closed until it is asked for again", async () => {
  const { button, dialog, limit, presented, sync } = await showLimit("business", false);
  expect(dialog()?.open).toBe(false);
  presented.set(true);
  await sync();
  expect(dialog()?.open).toBe(true);
  button("Close")?.click();
  await sync();
  expect(limit.open()).toBe(false);
  expect(dialog()?.open).toBe(false);
  limit.reopen();
  await sync();
  expect(dialog()?.open).toBe(true);
});
