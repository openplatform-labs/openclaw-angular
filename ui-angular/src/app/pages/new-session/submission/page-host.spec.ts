import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createPageHost } from "./page-host";

it("stands in for the component that shows it", () => {
  const focus = vi.fn();
  const host = createPageHost(focus);
  const element = document.body.appendChild(document.createElement("section"));
  onTestFinished(() => element.remove());
  const child = element.appendChild(document.createElement("input"));
  expect(host.page.contains(child)).toBe(false);
  const leave = host.mount(element, createPageInjector());
  expect(host.page.contains(child)).toBe(true);
  expect(host.page.isConnected).toBe(false);
  host.page.focusComposer();
  expect(focus).toHaveBeenCalledOnce();
  leave();
  expect(host.page.contains(child)).toBe(false);
});

it("reports an update once it is rendered, and none after the page left", async () => {
  const host = createPageHost(() => undefined);
  await expect(host.page.updateComplete).resolves.toBe(false);
  const leave = host.mount(document.createElement("section"), createPageInjector());
  const rendered = host.page.updateComplete;
  const settled = vi.fn();
  void rendered.then(settled);
  await Promise.resolve();
  expect(settled).not.toHaveBeenCalled();
  TestBed.tick();
  await expect(rendered).resolves.toBe(true);
  const abandoned = host.page.updateComplete;
  leave();
  await expect(abandoned).resolves.toBe(false);
});

it("keeps the component that took over when the previous one leaves", () => {
  const host = createPageHost(() => undefined);
  const next = document.createElement("section");
  const leave = host.mount(document.createElement("section"), createPageInjector());
  host.mount(next, createPageInjector());
  leave();
  expect(host.page.contains(next)).toBe(true);
});
