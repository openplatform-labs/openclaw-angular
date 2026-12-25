import { inject, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import { createGatewayHarness } from "@ui/lib/config/config-test-harness.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import { flush, waitForSettled } from "../../../agents/state/testing/page-root";
import { renderConfigSection } from "../../shell/testing/config-section-fixture";
import { buttonNamed, press, textOf } from "./settings-rows";

/** Test support only. A section on the real configuration capability, answered by `client`. */
export async function renderLiveSection(
  section: Type<unknown>,
  client: GatewayBrowserClient,
  options: { readonly pageId: ConfigPageId; readonly address?: string },
) {
  const { gateway, publish } = createGatewayHarness(client);
  const runtimeConfig = createRuntimeConfigCapability(gateway);
  onTestFinished(() => runtimeConfig.dispose());
  await runtimeConfig.ensureLoaded();
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_RUNTIME, useFactory: () => inject(APPLICATION_CONTEXT) }],
  });
  const navigate = vi.fn();
  const { element, fixture } = renderConfigSection(section, {
    ...options,
    context: { gateway, runtimeConfig, navigate },
  });
  return {
    element,
    fixture,
    gateway,
    runtimeConfig,
    navigate,
    client,
    publish: (...change: Parameters<typeof publish>) => {
      publish(...change);
      flush();
    },
  };
}

/** Presses a button that a person could press. */
export function use(container: ParentNode, name: string): HTMLElement {
  const button = buttonNamed(container, name);
  expect(button).toHaveProperty("disabled", false);
  press(button);
  return button;
}

export const waitForText = (container: ParentNode, text: string, selector?: string) =>
  waitForSettled(() =>
    expect(textOf(selector ? container.querySelector(selector) : (container as Element))).toContain(
      text,
    ),
  );

export const isBusy = (button: Element) => button.getAttribute("aria-busy") === "true";
