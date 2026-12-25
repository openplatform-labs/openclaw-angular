import { DestroyRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { SidebarAttentionStoreOwner } from "@ui/components/sidebar-attention-store.ts";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { ShellRegistration } from "./shell-registration.service";
import { setupRoot } from "./testing/root-fixture";

const setup = () => ({ ...setupRoot(), registration: TestBed.inject(ShellRegistration) });

it("reports the shell for as long as it is mounted", () => {
  const { registration, setShell } = setup();
  const [first, second] = [createPageInjector(), createPageInjector()];
  const old = { element: document.createElement("div") };
  const next = { element: document.createElement("div") };
  registration.mount(old, first.get(DestroyRef));
  expect(setShell).toHaveBeenLastCalledWith(old);
  registration.mount(next, second.get(DestroyRef));
  first.destroy();
  expect(setShell).toHaveBeenLastCalledWith(next);
  expect(registration.mounted()).toBe(next);
  second.destroy();
  expect(setShell).toHaveBeenLastCalledWith(null);
  expect(registration.mounted()).toBeNull();
});

it("starts the inbox when something shows it", async () => {
  const { registration, activate } = setup();
  const mentions = {};
  activate.mockReturnValue(mentions);
  const started = registration.activateAttention();
  expect(registration.activateAttention()).toBe(started);
  expect(await started).toBe(mentions);
  expect(activate).toHaveBeenCalledExactlyOnceWith(SidebarAttentionStoreOwner);
});

it("does not start the inbox of an application that ended", async () => {
  const { registration, activate, lifetime } = setup();
  const started = registration.activateAttention();
  lifetime.abort();
  expect(await started).toBeNull();
  expect(activate).not.toHaveBeenCalled();
});
