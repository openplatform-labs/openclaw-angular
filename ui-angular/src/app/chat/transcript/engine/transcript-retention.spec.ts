import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { collectGarbageForTest } from "../../../pages/chat/platform/testing/garbage-collection";
import { simulateTranscriptLayout } from "./testing/transcript-layout";
import { mountTranscriptPane, testRows, testViews } from "./testing/transcript-pane";

const isAlive = (reference: WeakRef<object>) => reference.deref() !== undefined;

it("keeps nothing of rows that were removed", async () => {
  const page = simulateTranscriptLayout();
  TestBed.configureTestingModule({ providers: [testViews] });
  const mounted = mountTranscriptPane();
  await page.settle();
  const { pane } = mounted;
  const removed = () => {
    const rows = pane.rows();
    const last = rows.at(-1)!;
    const references = [new WeakRef(last), new WeakRef(mounted.row(last.key)!)];
    pane.rows.set(testRows(5, 100));
    return references;
  };
  const obsolete = removed();
  await page.settle();
  expect(mounted.visible()).toHaveLength(5);
  // The spies of the simulation remember every element that they were asked about.
  page.restore();
  const control = new WeakRef({ unowned: true });
  await collectGarbageForTest();
  expect(isAlive(control)).toBe(false);
  expect(obsolete.map(isAlive)).toEqual([false, false]);
});
