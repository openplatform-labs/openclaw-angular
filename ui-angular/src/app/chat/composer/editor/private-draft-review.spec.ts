import { TestBed } from "@angular/core/testing";
import { i18n } from "@ui/i18n/index.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { registerChatAttachmentPayload } from "@ui/pages/chat/attachment-payload-store.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  reviewPrivateComposerDraft,
  type PrivateComposerDraft,
} from "../../../pages/chat/platform/private-composer-recovery-dialog";
import {
  button,
  installDialogDom,
  openModals,
  press,
} from "../../../shared/dialogs/testing/dialog-dom";
import { PrivateDraftReviewHost } from "./private-draft-review-host";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => {
  dom.restore();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.restoreAllMocks();
});

async function setup(overrides: Partial<PrivateComposerDraft> = {}) {
  const fixture = TestBed.createComponent(PrivateDraftReviewHost);
  document.body.append(fixture.nativeElement);
  const abort = new AbortController();
  const answer = reviewPrivateComposerDraft({
    text: "A private thought",
    attachments: [],
    hasGoal: false,
    pendingReads: 0,
    isCurrent: () => true,
    signal: abort.signal,
    ...overrides,
  });
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      await fixture.whenStable();
      await vi.dynamicImportSettled();
      await dom.completeFrames();
    }
  };
  await settle();
  return { fixture, abort, answer, settle };
}

const errorText = () => document.querySelector("[role=alert]")?.textContent?.trim();
const clipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

it("keeps the draft with the focused button, Escape and the close button", async () => {
  const first = await setup();
  expect(document.querySelector("cds-textarea")).toMatchObject({
    value: "A private thought",
    readonly: true,
  });
  expect(document.activeElement).toBe(button("Keep in this tab"));
  button("Keep in this tab").click();
  await expect(first.answer).resolves.toBe(false);
  first.fixture.destroy();
  const second = await setup();
  press("Escape");
  await expect(second.answer).resolves.toBe(false);
  await second.settle();
  expect(openModals()).toEqual([]);
});

it("discards only the draft that is shown", async () => {
  const { answer } = await setup();
  button("Discard this draft and refresh").click();
  await expect(answer).resolves.toBe(true);
  let current = true;
  const changed = await setup({ isCurrent: () => current });
  current = false;
  button("Discard this draft and refresh").click();
  await expect(changed.answer).resolves.toBe(false);
});

it("says that a copy failed, in the language of the page", async () => {
  clipboard(() => Promise.reject(new Error("denied")));
  const { settle } = await setup();
  expect(errorText()).toBe("");
  button("Copy text").click();
  await settle();
  const english = errorText();
  expect(english).toContain("copy");
  try {
    await i18n.setLocale("de");
    await settle();
    expect(errorText()).not.toBe(english);
    expect(errorText()).not.toBe("");
  } finally {
    await i18n.setLocale("en");
  }
});

it("copies the text", async () => {
  const writeText = vi.fn(async () => undefined);
  clipboard(writeText);
  const { settle } = await setup();
  button("Copy text").click();
  await settle();
  expect(writeText).toHaveBeenCalledExactlyOnceWith("A private thought");
  expect(button("Copied")).toBeDefined();
  expect(errorText()).toBe("");
});

it("saves an attachment, or says that it is gone", async () => {
  const url = vi.fn(() => "blob:draft");
  Object.assign(URL, { createObjectURL: url, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  const kept = registerChatAttachmentPayload({
    attachment: { id: "kept", mimeType: "text/plain", fileName: "notes.txt" },
    dataUrl: "data:text/plain;base64,SGk=",
    file: new File(["Hi"], "notes.txt", { type: "text/plain" }),
  });
  const gone: ChatAttachment = { id: "gone", mimeType: "image/png" };
  const { settle } = await setup({ text: "", attachments: [kept, gone] });
  expect(document.querySelector("cds-textarea")).toBeNull();
  button("Download notes.txt").click();
  await settle();
  expect(url).toHaveBeenCalledOnce();
  expect(errorText()).toBe("");
  button("Download image/png").click();
  await settle();
  expect(errorText()).toContain("no longer available");
});

it("mentions a goal and attachments that are still being read", async () => {
  await setup({ hasGoal: true, pendingReads: 1 });
  const body = document.querySelector(".private-draft-review")!.textContent;
  expect(body).toContain("goal change");
  expect(body).toContain("still being read");
});

it("uses the words of the caller", async () => {
  await setup({
    labels: { title: "Sign out?", description: "Why", text: "Your text", discard: "Sign out" },
  });
  expect(openModals()).toHaveLength(1);
  expect(document.querySelector(".oc-dialog__title")?.textContent).toBe("Sign out?");
  expect(document.querySelector("cds-textarea")).toMatchObject({ label: "Your text" });
  expect(button("Sign out")).toBeDefined();
});

it("ends with its request and with the host", async () => {
  const aborted = await setup();
  aborted.abort.abort();
  await expect(aborted.answer).resolves.toBe(false);
  const removed = await setup();
  removed.fixture.destroy();
  await expect(removed.answer).resolves.toBe(false);
});
