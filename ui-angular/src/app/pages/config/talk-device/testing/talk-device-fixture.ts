import type { Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { NativeDeviceSettingsCapability } from "@ui/app/native-device-settings.ts";
import { onTestFinished, vi } from "vitest";
import { gatewayHello } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { flush } from "../../../agents/state/testing/page-root";

type Gateway = ApplicationContext["gateway"];
export type WakeWordsRequest = (
  method: string,
  params: Record<string, unknown>,
) => Promise<unknown>;

/** Test support only. A gateway whose connection a test changes. Not connected without `request`. */
export function createTalkGateway(request?: WakeWordsRequest) {
  const listeners = new Set<() => void>();
  // SAFETY: the wake words only call request().
  const client = { request } as unknown as GatewayBrowserClient;
  const store = {
    connection: { gatewayUrl: "wss://gateway.example.test" },
    snapshot: {
      client: request ? client : null,
      phase: request ? "connected" : "disconnected",
      hello: request ? gatewayHello(["voicewake.get", "voicewake.set"]) : null,
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    // SAFETY: the wake words read the address, client, phase and hello, and subscribe.
    gateway: store as unknown as Gateway,
    setConnected(connected: boolean, gatewayUrl = store.connection.gatewayUrl) {
      store.connection.gatewayUrl = gatewayUrl;
      store.snapshot = {
        client,
        phase: connected ? "connected" : "reconnecting",
        hello: connected ? gatewayHello(["voicewake.get", "voicewake.set"]) : null,
      };
      listeners.forEach((listener) => listener());
      flush();
    },
  };
}

/** Test support only. Shows a section with what it reads of the shared context. */
export function renderTalkDevice(
  section: Type<unknown>,
  members: {
    readonly gateway?: Gateway;
    readonly nativeDeviceSettings?: NativeDeviceSettingsCapability | null;
  },
) {
  prepareJsdomForCarbon();
  TestBed.resetTestingModule();
  TestBed.overrideProvider(APPLICATION_CONTEXT, {
    useValue: { gateway: createTalkGateway().gateway, nativeDeviceSettings: null, ...members },
  });
  const fixture = TestBed.createComponent(section);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  flush();

  const rowTitle = (row: Element) =>
    row.querySelector(".settings-row__title")?.textContent?.trim() ?? "";
  const row = (title: string): HTMLElement => {
    const found = [...element.querySelectorAll<HTMLElement>(".settings-row")].find(
      (candidate) => rowTitle(candidate) === title,
    );
    if (!found) {
      throw new Error(`There is no row "${title}".`);
    }
    return found;
  };
  const list = (title: string) => {
    const found = row(title).querySelector("cds-select");
    if (!found) {
      throw new Error(`The row "${title}" has no list.`);
    }
    return found;
  };
  const items = (title: string) => [...row(title).querySelectorAll("cds-select-item")];
  return {
    element,
    row,
    list,
    titles: () => [...element.querySelectorAll(".settings-row")].map(rowTitle),
    toggle(title: string) {
      const found = row(title).querySelector("cds-toggle");
      if (!found) {
        throw new Error(`The row "${title}" has no switch.`);
      }
      return found;
    },
    options: (title: string) => items(title).map((item) => item.dataset["value"]),
    /** What the list shows, as one of its options. */
    chosen: (title: string) =>
      items(title).find((item) => item.value === list(title).value)?.dataset["value"],
    /** What Carbon does when somebody chooses the entry with this value. */
    choose(title: string, value: string) {
      const entry = items(title).find((item) => item.dataset["value"] === value);
      if (!entry) {
        throw new Error(`The list "${title}" has no entry "${value}".`);
      }
      const select = list(title);
      select.value = entry.value;
      select.dispatchEvent(
        new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: entry.value } }),
      );
    },
    /** The mark of the row while a change is on its way, or after it. */
    status: (title: string) =>
      row(title).querySelector<HTMLElement>(".settings-row__status")?.dataset["status"],
    button(text: string, within: ParentNode = element) {
      const found = [...within.querySelectorAll<HTMLElement>("cds-button, button")].find(
        (candidate) => candidate.textContent.includes(text),
      );
      if (!found) {
        throw new Error(`There is no button "${text}".`);
      }
      return found;
    },
    destroy: () => fixture.destroy(),
  };
}

/** Test support only. Lets `milliseconds` of faked time pass, and draws. */
export async function pass(milliseconds = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(milliseconds);
  flush();
  await vi.advanceTimersByTimeAsync(0);
  flush();
}
