import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  Injector,
  inputBinding,
  outputBinding,
  type Provider,
  signal,
  type Type,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { flush } from "../../cards/testing/settle";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

export type MountedView = {
  readonly host: HTMLElement;
  /** Replaces the values of some inputs and draws. */
  readonly set: (inputs: Readonly<Record<string, unknown>>) => void;
  readonly unmount: () => void;
};

type MountOptions = {
  readonly providers?: Provider[];
  readonly host?: HTMLElement;
  readonly outputs?: Readonly<Record<string, (value: never) => void>>;
};

/**
 * Creates a component on the page until the test ends. Inputs that a test wants to change later
 * have to be named from the start.
 */
export function mountView(
  type: Type<unknown>,
  inputs: Readonly<Record<string, unknown>> = {},
  { providers = [], host = document.createElement("div"), outputs = {} }: MountOptions = {},
): MountedView {
  const removable = !host.isConnected;
  if (removable) {
    document.body.append(host);
  }
  const values = new Map<string, WritableSignal<unknown>>(
    Object.entries(inputs).map(([name, value]) => [name, signal(value)]),
  );
  const component = createComponent(type, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
    elementInjector: Injector.create({ providers }),
    bindings: [
      ...[...values].map(([name, value]) => inputBinding(name, value)),
      ...Object.entries(outputs).map(([name, listener]) => outputBinding<never>(name, listener)),
    ],
  });
  const root = component.location.nativeElement as HTMLElement;
  host.append(root);
  TestBed.inject(ApplicationRef).attachView(component.hostView);
  let mounted = true;
  const unmount = () => {
    if (mounted) {
      mounted = false;
      component.destroy();
      root.remove();
      if (removable) {
        host.remove();
      }
    }
  };
  onTestFinished(unmount);
  flush();
  return {
    host,
    unmount,
    set: (next) => {
      for (const [name, value] of Object.entries(next)) {
        const target = values.get(name);
        if (!target) {
          throw new Error(`The view was created without the input ${name}.`);
        }
        target.set(value);
      }
      flush();
    },
  };
}
