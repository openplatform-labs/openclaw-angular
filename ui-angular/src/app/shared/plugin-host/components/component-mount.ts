import {
  ApplicationRef,
  type Binding,
  type ComponentRef,
  createComponent,
  type EnvironmentInjector,
  type Injector,
  type Type,
  untracked,
} from "@angular/core";

export type AttachedComponent<C> = {
  readonly ref: ComponentRef<C>;
  readonly element: HTMLElement;
  /** The element leaves the page first, so that a dialog can give the focus back. */
  remove(): void;
};

/** Creates a component outside of any template. The caller puts the element on the page. */
export function attachComponent<C>(
  environmentInjector: EnvironmentInjector,
  component: Type<C>,
  options: { bindings?: Binding[]; projectableNodes?: Node[][]; elementInjector?: Injector } = {},
): AttachedComponent<C> {
  return untracked(() => {
    const application = environmentInjector.get(ApplicationRef);
    const ref = createComponent(component, { ...options, environmentInjector });
    application.attachView(ref.hostView);
    // SAFETY: a component without a hostElement gets a new element from its selector.
    const element = ref.location.nativeElement as HTMLElement;
    return {
      ref,
      element,
      remove: () =>
        untracked(() => {
          element.remove();
          ref.destroy();
        }),
    };
  });
}
