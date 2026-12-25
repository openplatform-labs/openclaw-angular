import { DestroyRef, DOCUMENT, effect, inject } from "@angular/core";

/**
 * The title of a document that has no shell. Another title that was set meanwhile stays when the
 * page goes. Call it in an injection context.
 */
export function connectDocumentTitle(title: () => string): void {
  const document = inject(DOCUMENT);
  const previous = document.title;
  let active: string | undefined;
  effect(() => {
    active = title();
    document.title = active;
  });
  inject(DestroyRef).onDestroy(() => {
    if (active !== undefined && document.title === active) {
      document.title = previous;
    }
  });
}
