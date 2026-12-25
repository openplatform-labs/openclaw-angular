import { TestBed } from "@angular/core/testing";
import type { ScopeUpgradeState } from "@ui/app/device-scope-upgrade-availability.ts";
import { afterEach, expect, it, vi } from "vitest";
import { ScopeUpgradeActions } from "./scope-upgrade-actions.component";

// The owner of the request, which ui/src tests and this app imports unchanged.
await import("@ui/app/device-scope-upgrade-owner.runtime.test.ts");

afterEach(() => document.body.replaceChildren());

function mount(state: ScopeUpgradeState) {
  const fixture = TestBed.createComponent(ScopeUpgradeActions);
  document.body.append(fixture.nativeElement);
  const show = (next: ScopeUpgradeState) => {
    fixture.componentRef.setInput("state", next);
    fixture.detectChanges();
  };
  show(state);
  const events: string[] = [];
  const { requestAccess, retryRequest, cancelRequest } = fixture.componentInstance;
  requestAccess.subscribe(() => events.push("request"));
  retryRequest.subscribe(() => events.push("retry"));
  cancelRequest.subscribe(() => events.push("cancel"));
  const buttons = () => [...document.body.querySelectorAll("button")];
  return { show, events, buttons, labels: () => buttons().map((b) => b.textContent?.trim()) };
}

it.each<[ScopeUpgradeState, string[]]>([
  [{ phase: "hidden" }, []],
  [{ phase: "guidance" }, []],
  [{ phase: "guidance", reason: "role" }, []],
  [{ phase: "available" }, ["Request admin"]],
  [{ phase: "requesting" }, ["Requesting…"]],
  [{ phase: "pending", requestId: "r1" }, ["Retry", "Cancel"]],
  [{ phase: "rejected", requestId: "r1", expired: false }, ["Retry", "Cancel"]],
  [{ phase: "error", message: "Offline", retryable: true }, ["Retry", "Cancel"]],
  [{ phase: "error", message: "Denied", retryable: false }, ["Cancel"]],
])("offers what %j allows", (state, expected) => {
  expect(mount(state).labels()).toEqual(expected);
});

it("asks once, and keeps the focus on the way to the answer", () => {
  const { show, events, buttons } = mount({ phase: "available" });
  const [request] = buttons();
  request!.focus();
  request!.click();
  show({ phase: "requesting" });
  expect(buttons()[0]).toBe(request);
  expect(request!.getAttribute("aria-disabled")).toBe("true");
  request!.click();
  expect(events).toEqual(["request"]);
  show({ phase: "pending", requestId: "r1" });
  const [retry, cancel] = buttons();
  expect(document.activeElement).toBe(retry);
  retry!.click();
  cancel!.click();
  expect(events).toEqual(["request", "retry", "cancel"]);
});

it("leaves the focus alone when it is elsewhere", () => {
  const field = document.createElement("input");
  const { show } = mount({ phase: "requesting" });
  document.body.append(field);
  const focus = vi.spyOn(HTMLButtonElement.prototype, "focus");
  field.focus();
  show({ phase: "pending", requestId: "r1" });
  expect(document.activeElement).toBe(field);
  expect(focus).not.toHaveBeenCalled();
  focus.mockRestore();
});
