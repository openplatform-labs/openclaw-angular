import { DestroyRef, DOCUMENT, signal, type Signal } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export function createDocumentVisibility(options?: AdapterOptions): Signal<boolean> {
  const injector = adapterInjector(createDocumentVisibility, options);
  const document = injector.get(DOCUMENT);
  const read = () => document.visibilityState !== "hidden";
  const visible = signal(read());
  injector
    .get(DestroyRef)
    .onDestroy(listen(document, "visibilitychange", () => visible.set(read())));
  return visible.asReadonly();
}
