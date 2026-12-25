import { afterRenderEffect, DestroyRef, untracked } from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeResize } from "../../../core/adapters/observers";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type LayoutMeasurementOptions = AdapterOptions & {
  /** A change of their size measures again. Nothing is measured while the first is detached. */
  targets: () => readonly (Element | undefined)[];
  /** Measures right after the render that brought a change, not in the next frame. */
  sync?: boolean;
};

/**
 * Reads the layout after `changed` gives a new value and after `targets` change their size. All
 * lists of a page read first and write afterwards. Returns a function that asks for a new reading.
 * Replaces ui/src/lib/reactive/layout-measurement.ts.
 */
export function createLayoutMeasurement<T>(
  changed: () => T,
  measure: (value: T) => (() => void) | void,
  options: LayoutMeasurementOptions,
): () => void {
  const injector = adapterInjector(createLayoutMeasurement, options);
  const key = {};
  const observed = new Map<Element, () => void>();
  let current: { value: T } | undefined;

  const release = () => {
    observed.forEach((stop) => stop());
    observed.clear();
  };
  const read = () => {
    const targets = new Set(options.targets().filter((target) => target !== undefined));
    const [first] = targets;
    if (!current || !first?.isConnected) {
      release();
      return undefined;
    }
    for (const target of targets) {
      if (!observed.has(target)) {
        observed.set(target, observeResize([target], schedule));
      }
    }
    for (const [target, stop] of observed) {
      if (!targets.has(target)) {
        stop();
        observed.delete(target);
      }
    }
    return measure(current.value);
  };
  const schedule = () => {
    if (current) {
      scheduleLayout(key, () => untracked(read));
    }
  };

  afterRenderEffect(
    {
      mixedReadWrite: () => {
        current = { value: changed() };
        if (options.sync) {
          cancelLayout(key);
          untracked(() => read()?.());
        } else {
          schedule();
        }
      },
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    current = undefined;
    cancelLayout(key);
    release();
  });
  return schedule;
}
