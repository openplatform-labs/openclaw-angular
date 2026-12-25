import { vi } from "vitest";

/**
 * Test support only: holds back the result of the next `count` openings of an existing database.
 * `release()` lets the oldest held one through. ui/src tests hold module functions instead, which
 * bundled modules do not allow.
 */
export function holdDatabaseOpens(count = 1) {
  const open = indexedDB.open.bind(indexedDB);
  const opening = vi.spyOn(indexedDB, "open");
  const gates = Array.from({ length: count }, () => Promise.withResolvers<void>());
  for (const { promise } of gates) {
    opening.mockImplementationOnce((...args) => {
      const request = open(...args);
      const listen = request.addEventListener.bind(request);
      vi.spyOn(request, "addEventListener").mockImplementation(
        (type: string, listener: EventListenerOrEventListenerObject, options) =>
          listen(
            type,
            type === "success" && typeof listener === "function"
              ? (event: Event) => void promise.then(() => listener(event))
              : listener,
            options,
          ),
      );
      return request;
    });
  }
  return { opening, release: () => gates.shift()?.resolve() };
}
