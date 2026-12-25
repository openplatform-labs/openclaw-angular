import { computed, DestroyRef, inject, signal } from "@angular/core";
import { createSharedOwnerProjection } from "@ui/lib/reactive/shared-owner-projection.ts";
import { describe, expect, it, vi } from "vitest";
import { createDetachedRoot } from "./detached-root";

describe("createDetachedRoot", () => {
  it("destroys what it owns only when it is disposed", () => {
    const destroyed = vi.fn();
    const dispose = createDetachedRoot((end) => {
      inject(DestroyRef).onDestroy(destroyed);
      return end;
    });
    expect(destroyed).not.toHaveBeenCalled();
    dispose();
    expect(destroyed).toHaveBeenCalledOnce();
  });

  it("does not make the computed that asks first depend on what it reads", () => {
    const inner = signal(1);
    const run = vi.fn(() => createDetachedRoot(() => inner()));
    const outer = computed(run);
    expect(outer()).toBe(1);
    inner.set(2);
    expect(outer()).toBe(1);
    expect(run).toHaveBeenCalledOnce();
  });

  it("lets a shared projection start inside a computed and keep following its source", () => {
    const listeners = new Set<() => void>();
    const source = {
      value: 1,
      subscribe(notify: () => void) {
        listeners.add(notify);
        return () => listeners.delete(notify);
      },
    };
    const shared = createSharedOwnerProjection((owner: typeof source) => owner.value);
    const shown = computed(() => shared(source).read());
    expect(shown()).toBe(1);
    source.value = 2;
    listeners.forEach((notify) => notify());
    expect(shown()).toBe(2);
  });
});
