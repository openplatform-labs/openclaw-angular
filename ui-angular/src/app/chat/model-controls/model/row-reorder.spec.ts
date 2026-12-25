import { signal } from "@angular/core";
import { expect, it, onTestFinished, vi } from "vitest";
import { createRowReorder } from "./row-reorder";

/** jsdom has no drag events, so these carry only what a drop needs. */
function dragEvent(type: string, target: Element, clientY = 0) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
  const dataTransfer = { effectAllowed: "", dropEffect: "", setData: vi.fn() };
  Object.defineProperties(event, {
    dataTransfer: { value: dataTransfer },
    currentTarget: { value: target },
  });
  return event as DragEvent;
}

function mountRows() {
  const scope = signal<object | undefined>({});
  const disabled = signal(false);
  const move = vi.fn();
  const reorder = createRowReorder({
    scope,
    rows: () => ["a", "b", "c"],
    disabled,
    move,
  });
  const row = document.createElement("div");
  document.body.append(row);
  onTestFinished(() => row.remove());
  vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 20));
  return { scope, disabled, move, reorder, row };
}

it("shows on which side a dragged row lands, and moves it there", () => {
  const { reorder, row, move } = mountRows();
  reorder("a").onDragStart(dragEvent("dragstart", row));
  expect(reorder("a").dragging).toBe(true);
  const next = dragEvent("dragover", row, 2);
  reorder("b").onDragOver(next);
  // Before the next row is where it is already.
  expect(next.defaultPrevented).toBe(false);
  expect(reorder("b").indicator).toBeUndefined();
  reorder("b").onDragOver(dragEvent("dragover", row, 18));
  expect(reorder("b").indicator).toBe("after");
  reorder("b").onDragLeave(dragEvent("dragleave", row));
  expect(reorder("b").indicator).toBeUndefined();
  reorder("c").onDrop(dragEvent("drop", row, 2));
  expect(move).toHaveBeenCalledExactlyOnceWith("a", "c", "before", false);
  expect(reorder("a").dragging).toBe(false);
});

it("does not drop into another list or while the order is locked", () => {
  const { reorder, row, move, scope, disabled } = mountRows();
  reorder("a").onDragStart(dragEvent("dragstart", row));
  scope.set({});
  reorder("c").onDrop(dragEvent("drop", row, 18));
  expect(move).not.toHaveBeenCalled();
  disabled.set(true);
  const start = dragEvent("dragstart", row);
  reorder("b").onDragStart(start);
  expect(start.defaultPrevented).toBe(true);
  reorder("b").onMove(1);
  expect(move).not.toHaveBeenCalled();
});

it("moves by one place with the keyboard, not past the ends", () => {
  const { reorder, move } = mountRows();
  reorder("a").onMove(-1);
  expect(move).not.toHaveBeenCalled();
  reorder("a").onMove(1);
  expect(move).toHaveBeenLastCalledWith("a", "b", "after", true);
  reorder("c").onMove(-1);
  expect(move).toHaveBeenLastCalledWith("c", "b", "before", true);
});
