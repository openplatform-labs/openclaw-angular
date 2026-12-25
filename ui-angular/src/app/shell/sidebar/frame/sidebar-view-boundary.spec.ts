import { Component, input, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { SidebarViewBoundary } from "./sidebar-view-boundary";

prepareJsdomForCarbon();

@Component({ selector: "test-view", template: "{{ name() }}" })
class TestView {
  readonly name = input.required<string>();
}

async function mount(load: () => Promise<Type<unknown>>) {
  const fixture = TestBed.createComponent(SidebarViewBoundary);
  fixture.componentRef.setInput("load", load);
  fixture.componentRef.setInput("inputs", { name: "People" });
  fixture.autoDetectChanges();
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => element.remove());
  const button = () => element.querySelector<HTMLElement>("button");
  return { fixture, element, button };
}

it("shows rows until the view is there", async () => {
  const code = Promise.withResolvers<Type<unknown>>();
  const { fixture, element } = await mount(() => code.promise);
  await vi.waitFor(() =>
    expect(element.querySelector('[role="status"][aria-busy="true"]')).not.toBeNull(),
  );
  code.resolve(TestView);
  await vi.waitFor(() => expect(element.querySelector("test-view")?.textContent).toBe("People"));
  expect(element.querySelector('[role="status"]')).toBeNull();
  const view = element.querySelector("test-view");
  fixture.componentRef.setInput("inputs", { name: "Everyone" });
  await fixture.whenStable();
  expect(element.querySelector("test-view")).toBe(view);
  expect(view?.textContent).toBe("Everyone");
});

it("tries an ordinary failure again without reloading the document", async () => {
  const load = vi
    .fn<() => Promise<Type<unknown>>>()
    .mockRejectedValueOnce(new Error("Temporary failure"))
    .mockResolvedValue(TestView);
  const { element, button } = await mount(load);
  await vi.waitFor(() => expect(button()?.textContent).toContain("Retry"));
  button()?.click();
  await vi.waitFor(() => expect(element.querySelector("test-view")).not.toBeNull());
  expect(load).toHaveBeenCalledTimes(2);
});

it("offers to reload when the gateway has a newer build", async () => {
  const { button } = await mount(() =>
    Promise.reject(new TypeError("Failed to fetch dynamically imported module")),
  );
  await vi.waitFor(() => expect(button()?.textContent).toContain("Reload"));
});
