import { TestBed } from "@angular/core/testing";
import { vi } from "vitest";
import type { LoginConnectionState } from "../../root/login-connection";
import { LoginGate } from "../login-gate";
import { fakeLoginConnection } from "./fake-connection";
import { prepareLoginDom } from "./login-dom";

/** Test support only. The login page around a connection whose calls are recorded. */
export function mountGate(state: Partial<LoginConnectionState> = {}) {
  prepareLoginDom();
  const { connection, patch } = fakeLoginConnection(state);
  const calls = {
    setGatewayUrl: vi.spyOn(connection, "setGatewayUrl"),
    setSecret: vi.spyOn(connection, "setSecret"),
    toggleSecret: vi.spyOn(connection, "toggleSecret"),
    connect: vi.spyOn(connection, "connect"),
    connectPaired: vi.spyOn(connection, "connectPaired"),
  };
  const fixture = TestBed.createComponent(LoginGate);
  fixture.componentRef.setInput("connection", connection);
  document.body.append(fixture.nativeElement);
  TestBed.tick();
  const element = fixture.nativeElement as HTMLElement;
  const find = <T extends Element = HTMLElement>(selector: string) =>
    element.querySelector<T>(selector);
  return {
    fixture,
    element,
    calls,
    find,
    part(name: string): HTMLElement {
      const found = find(`.login-gate__${name}`);
      if (!found) {
        throw new Error(`The login page has no "${name}".`);
      }
      return found;
    },
    text: (selector: string) => find(selector)?.textContent?.trim(),
    steps: () =>
      [...element.querySelectorAll(".login-gate__failure-steps li")].map((step) =>
        step.textContent?.trim(),
      ),
    patch(change: Partial<LoginConnectionState>): void {
      patch(change);
      TestBed.tick();
    },
    /** Types into the field with this id. */
    type(id: string, value: string): void {
      const field = find<HTMLInputElement>(`#${id}`);
      if (!field) {
        throw new Error(`The login page has no field "${id}".`);
      }
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      TestBed.tick();
    },
    button(text: string): HTMLElement {
      const found = [...element.querySelectorAll<HTMLElement>("cds-button")].find(
        (candidate) => candidate.textContent?.trim() === text,
      );
      if (!found) {
        throw new Error(`The login page has no button "${text}".`);
      }
      return found;
    },
  };
}

export type MountedGate = ReturnType<typeof mountGate>;
