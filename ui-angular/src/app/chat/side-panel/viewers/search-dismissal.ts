import { DOCUMENT, effect, untracked } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { DetailPanel } from "./detail-panel";

export type SearchDismissalElements = {
  /** The floating controls of the phone reader. */
  controls: () => HTMLElement | null | undefined;
  /** The search bar inside them. */
  searchBar: () => HTMLElement | null | undefined;
  active: () => boolean;
};

/** Closes the search in the phone reader when something else is pressed. */
export function createSearchDismissal(
  panel: Pick<DetailPanel, "edit" | "presentation">,
  elements: SearchDismissalElements,
  options?: AdapterOptions,
): void {
  const injector = adapterInjector(createSearchDismissal, options);
  const document = injector.get(DOCUMENT);
  const { search } = panel.presentation;
  effect(
    (onCleanup) => {
      if (!search.open() || !elements.active() || panel.edit.editing()) {
        return;
      }
      const onPointerDown = (event: Event) => {
        const controls = untracked(elements.controls);
        const searchBar = untracked(elements.searchBar);
        if (
          controls &&
          !controls.closest("[inert], [hidden]") &&
          controls.checkVisibility({ checkVisibilityCSS: true }) &&
          !(searchBar && event.composedPath().includes(searchBar))
        ) {
          search.close("outside");
        }
      };
      document.addEventListener("pointerdown", onPointerDown, true);
      onCleanup(() => document.removeEventListener("pointerdown", onPointerDown, true));
    },
    { injector },
  );
}
