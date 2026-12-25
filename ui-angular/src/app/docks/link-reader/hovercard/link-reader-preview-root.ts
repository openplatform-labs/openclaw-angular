import {
  type ApplicationRef,
  createComponent,
  effect,
  type InputSignal,
  inputBinding,
  signal,
  type Type,
  untracked,
} from "@angular/core";
import { observeResize } from "@ui/lib/reactive/observers.ts";

/** What a card shows. */
export type PreviewContents<T> = { readonly value: InputSignal<T> };

const applications: ApplicationRef[] = [];
const roots = new WeakMap<HTMLDivElement, () => void>();

/** The hovercard code of ui/src asks for cards from outside Angular. This says who draws them. */
export function drawPreviewsWith(application: ApplicationRef): () => void {
  applications.push(application);
  return () => {
    const index = applications.lastIndexOf(application);
    if (index >= 0) {
      applications.splice(index, 1);
    }
  };
}

export function disposePreview(card: HTMLDivElement): void {
  roots.get(card)?.();
  roots.delete(card);
}

/**
 * Substitute for ui/src/components/link-reader-preview-root.tsx. The returned function fills a
 * card, or updates what it filled before. The contents are in the document when `afterCommit` runs.
 */
export function createPreviewRenderer<T>(
  contents: Type<PreviewContents<T>>,
  label: (value: T) => string,
) {
  const updates = new WeakMap<HTMLDivElement, (value: T) => void>();
  const start = (card: HTMLDivElement, value: T, afterCommit: () => void) => {
    const application = applications.at(-1);
    if (!application) {
      throw new Error("Link previews need an application that draws them.");
    }
    disposePreview(card);
    const { injector } = application;
    const current = signal(value);
    const hostElement = document.createElement("app-link-preview");
    hostElement.style.display = "contents";
    const component = createComponent(contents, {
      environmentInjector: injector,
      hostElement,
      bindings: [inputBinding("value", current)],
    });
    application.attachView(component.hostView);
    const commit = () => {
      card.setAttribute("aria-label", label(current()));
      component.changeDetectorRef.detectChanges();
    };
    commit();
    card.append(hostElement);
    const language = effect(() => card.setAttribute("aria-label", label(current())), { injector });
    const stopResize = observeResize([card], afterCommit);
    updates.set(card, (next) => {
      current.set(next);
      commit();
      afterCommit();
    });
    roots.set(card, () => {
      updates.delete(card);
      stopResize();
      language.destroy();
      component.destroy();
      hostElement.remove();
    });
    afterCommit();
  };
  return (card: HTMLDivElement, value: T, afterCommit: () => void): void =>
    untracked(() => {
      const update = updates.get(card);
      if (update) {
        update(value);
      } else {
        start(card, value, afterCommit);
      }
    });
}
