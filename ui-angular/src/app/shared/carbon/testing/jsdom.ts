/**
 * Adds what Carbon's elements need on their first render and jsdom does not have. Call it once at the
 * top of a spec that creates one. Form submission, sizes and focus rings need a browser to check.
 */
export function prepareJsdomForCarbon(): void {
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  const internals = globalThis.ElementInternals.prototype as Partial<ElementInternals>;
  internals.setFormValue ??= () => undefined;
  internals.setValidity ??= () => undefined;
  internals.checkValidity ??= () => true;
  internals.reportValidity ??= () => true;
}
