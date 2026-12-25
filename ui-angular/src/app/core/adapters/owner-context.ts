import { assertInInjectionContext, inject, Injector } from "@angular/core";

/** Call an adapter in an injection context, or pass the injector whose lifetime it should follow. */
export type AdapterOptions = { injector?: Injector };

export function adapterInjector(adapter: Function, options: AdapterOptions | undefined): Injector {
  if (options?.injector) {
    return options.injector;
  }
  assertInInjectionContext(adapter);
  return inject(Injector);
}

/** Object.is, extended to the elements of arrays and the fields of plain objects. */
export function sameScope(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, i) => Object.is(item, right[i]));
  }
  if (!isPlainObject(left) || !isPlainObject(right)) {
    return false;
  }
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && Object.is(left[key], right[key]))
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}
