import { TestBed } from "@angular/core/testing";
import { createBoardWidget } from "@ui/lib/board/widget.test-support.ts";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { BoardWidgetCell } from "./board-widget-cell";

prepareJsdomForPopovers();

afterEach(() => document.body.replaceChildren());

it.each(["allow", "reject"])("keeps the focus in the widget after %s", async (answer) => {
  const fixture = TestBed.createComponent(BoardWidgetCell);
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  const pending = createBoardWidget({ grantState: "pending" });
  const grant = vi.fn(async () => undefined);
  fixture.componentRef.setInput("widget", pending);
  fixture.componentRef.setInput("rect", { name: pending.name, x: 0, y: 0, w: 4, h: 4 });
  fixture.componentRef.setInput("callbacks", { grant, focusChanged: vi.fn() });
  await fixture.whenStable();
  const button = host.querySelector<HTMLElement>(`[data-test-id="board-grant-${answer}"]`)!;
  button.focus();
  button.click();
  await fixture.whenStable();
  const decision = answer === "allow" ? "granted" : "rejected";
  expect(grant).toHaveBeenCalledExactlyOnceWith(pending.name, decision);
  fixture.componentRef.setInput("widget", { ...pending, grantState: decision, revision: 2 });
  await fixture.whenStable();
  expect(button.isConnected).toBe(false);
  expect(document.activeElement).toBe(host.querySelector(".board-widget"));
});
