import { DestroyRef, effect, signal, untracked } from "@angular/core";
import { MarkdownBlocks } from "@ui/components/markdown-blocks-owner.ts";
import {
  PRESENTATION_CHANGED_EVENT,
  type PresentationBinding,
  type PresentationValue,
} from "@ui/lib/presentation.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";

/**
 * Angular version of markdownBlocksRef in ui/src/components/markdown-element-refs-solid.ts. Runs
 * the enhancements of rendered markdown inside the element passed to the returned function: table
 * overflow, code width and deferred highlighting, diagrams and file link checks. They pause while
 * `presented` is false or the document is hidden.
 */
export function markdownBlocksRef(
  presented: () => PresentationValue,
  onFileLinks?: (links: HTMLElement[]) => void,
  fileLinkScope?: () => string | undefined,
  options?: AdapterOptions,
): (element: HTMLElement) => void {
  const injector = adapterInjector(markdownBlocksRef, options);
  const owner = signal<MarkdownBlocks | undefined>(undefined);
  let root: HTMLElement | undefined;
  let destroyed = false;
  let binding: PresentationBinding | undefined;
  let stopBinding: (() => void) | undefined;

  const readPresentation = (value: PresentationValue): boolean => {
    const next = typeof value === "boolean" ? undefined : value;
    if (binding?.owner !== next?.owner) {
      stopBinding?.();
      stopBinding =
        next &&
        listen(next.owner, PRESENTATION_CHANGED_EVENT, () => {
          if (binding?.isPresented() === false) {
            untracked(owner)?.update(false);
          }
        });
    }
    binding = next;
    return typeof value === "boolean" ? value : value.isPresented();
  };

  effect(
    () => {
      const current = owner();
      const value = presented();
      const scope = fileLinkScope?.();
      untracked(() => {
        const active = readPresentation(value);
        current?.refreshFileLinks(scope);
        current?.update(active);
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    stopBinding?.();
    untracked(owner)?.dispose();
  });

  return (element) => {
    if (destroyed || element === root) {
      return;
    }
    root = element;
    untracked(() => {
      owner()?.dispose();
      owner.set(new MarkdownBlocks(element, onFileLinks));
    });
  };
}
