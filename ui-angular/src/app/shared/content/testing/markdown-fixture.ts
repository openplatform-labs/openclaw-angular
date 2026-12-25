import { createEnvironmentInjector, EnvironmentInjector, signal, type Signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideMarkdownViews, type MarkdownViewLoaders } from "../markdown-views";

/** Test support only. A signal as a read and write pair, as the ui/src tests use it. */
export function state<T>(initial: T): [Signal<T>, (value: T) => void] {
  const value = signal(initial);
  return [value.asReadonly(), (next) => value.set(next)];
}

/** Test support only. Runs `create` in an injector of its own, which `unmount` destroys. */
export function mountRef<E extends ParentNode & Node>(
  create: () => (element: E) => void,
  target: E,
): { container: HTMLElement; unmount: () => void } {
  const container = document.body.appendChild(document.createElement("div"));
  container.append(target);
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  injector.runInContext(create)(target);
  TestBed.tick();
  let mounted = true;
  return {
    container,
    unmount: () => {
      if (mounted) {
        mounted = false;
        injector.destroy();
        container.remove();
      }
    },
  };
}

/** Test support only. Returns a function that removes the views again. */
export function registerViews(views: MarkdownViewLoaders): () => void {
  const injector = createEnvironmentInjector(
    [provideMarkdownViews(() => views)],
    TestBed.inject(EnvironmentInjector),
  );
  return () => injector.destroy();
}
