import { EnvironmentInjector, type Provider } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { flush } from "../../../chat/tools/cards/testing/settle";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createControlUiComponents } from "../components/control-ui-components";
import { registerPluginEnvironment } from "../components/environment";

/** Makes the context the one of the application. Call it before anything is injected. */
export function provideContext(context: ApplicationContext, providers: Provider[] = []): void {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }, ...providers],
  });
  registerPluginEnvironment(context, TestBed.inject(EnvironmentInjector));
}

/** `host.components` for one plugin, and a container on the page for what it mounts. */
export function createPluginComponents(context: ApplicationContext) {
  const lifetime = new AbortController();
  const onError = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  onTestFinished(() => {
    lifetime.abort();
    container.remove();
  });
  const components = createControlUiComponents({
    current: () => context,
    signal: lifetime.signal,
    onError,
  });
  return { components, container, lifetime, onError };
}

/** Ends the turn: views follow in a microtask, templates with the next tick. */
export async function turn(): Promise<void> {
  flush();
  await Promise.resolve();
  await Promise.resolve();
  flush();
}
