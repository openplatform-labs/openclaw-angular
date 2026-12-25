import { TestBed } from "@angular/core/testing";
import { vi } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";

/** Test support only. Runs effects before each check, as change detection does in a view. */
export async function eventually(check: () => void): Promise<void> {
  await vi.waitFor(() => {
    TestBed.tick();
    check();
  });
}

/** An owner that the test can destroy. */
export function previewOwner() {
  const injector = createPageInjector();
  return { injector, close: () => injector.destroy() };
}

/** A response that ends only when its request is aborted. */
export const abortableFetch: typeof fetch = async (_input, init) =>
  new Response(
    new ReadableStream({
      start(controller) {
        init?.signal?.addEventListener("abort", () =>
          controller.error(new DOMException("Aborted", "AbortError")),
        );
      },
    }),
  );
