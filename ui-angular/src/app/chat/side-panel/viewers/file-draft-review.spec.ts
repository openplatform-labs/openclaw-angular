import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  reviewFileDrafts,
  type FileDraft,
} from "../../../pages/chat/live-events/substitutes/file-draft-recovery-dialog";
import {
  button,
  installDialogDom,
  openModals,
} from "../../../shared/dialogs/testing/dialog-dom";
import { FileDraftReviewHost } from "./file-draft-review-host";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
});
afterEach(() => {
  dom.restore();
  Reflect.deleteProperty(navigator, "clipboard");
  vi.restoreAllMocks();
});

const draft = (name: string, patch: Partial<FileDraft> = {}): FileDraft => ({
  name,
  path: `notes/${name}`,
  context: undefined,
  content: `${name} draft`,
  isCurrent: () => true,
  discard: vi.fn(() => true),
  ...patch,
});

async function review(drafts: FileDraft[]) {
  const fixture = TestBed.createComponent(FileDraftReviewHost);
  document.body.append(fixture.nativeElement);
  const answer = reviewFileDrafts(drafts);
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      await fixture.whenStable();
      await vi.dynamicImportSettled();
      await dom.completeFrames();
    }
  };
  await settle();
  return { fixture, answer, settle };
}
const groups = () => [...document.querySelectorAll<HTMLElement>('section[role="group"]')];
const clipboard = (writeText: () => Promise<void>) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

it("names each draft with its session and shows its text", async () => {
  const { answer } = await review([
    draft("first.md", {
      context: { sessionTitle: "Harbour", paneLabel: "Pane 1", sessionKey: "agent:main:a" },
    }),
  ]);
  expect(groups()[0]?.getAttribute("aria-label")).toBe(
    "notes/first.md — Harbour — Pane 1 — agent:main:a",
  );
  expect(document.querySelector("cds-textarea")).toMatchObject({
    value: "first.md draft",
    readonly: true,
  });
  button("Keep drafts").click();
  await answer;
});

it("keeps the buttons of the other drafts and moves the focus of a discarded one", async () => {
  const first = draft("first.md");
  const second = draft("second.md");
  const { answer, settle } = await review([first, second]);
  const secondCopy = button("Copy second.md");
  const discard = button("Discard first.md");
  discard.focus();
  discard.click();
  await settle();
  expect(first.discard).toHaveBeenCalledOnce();
  expect(groups()).toHaveLength(1);
  expect(button("Copy second.md")).toBe(secondCopy);
  expect(document.activeElement).toBe(button("Keep drafts"));
  button("Discard second.md").click();
  await answer;
  await settle();
  expect(openModals()).toHaveLength(0);
});

it("says what was copied, and why a copy failed", async () => {
  const { answer, settle } = await review([draft("first.md")]);
  const copy = button("Copy first.md");
  clipboard(async () => {});
  copy.click();
  await settle();
  expect(copy.textContent).toContain("Copied");
  clipboard(async () => {
    throw new Error("denied");
  });
  copy.click();
  await settle();
  expect(document.querySelector("[role=alert]")?.textContent?.trim()).not.toBe("");
  button("Keep drafts").click();
  await answer;
});
