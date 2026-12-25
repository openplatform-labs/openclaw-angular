import { type Injector, signal, type WritableSignal } from "@angular/core";
import type { PersonCardInput } from "../../../../shared/identity/person-activity-card";
import {
  mountPersonActivityCard,
  type PersonCardState,
} from "../../../../shared/identity/person-activity-hovercard";

/**
 * Substitute for ui/src/components/person-activity-card.tsx, for sidebar-people.runtime.ts, which
 * opens the card of a person in the sidebar and hands it over here to be drawn.
 */

export type { PersonCardInput };
type CardValue = PersonCardState | { readonly read: PersonCardState };

const cards = new WeakMap<HTMLElement, { state: WritableSignal<CardValue>; dispose: () => void }>();
let owner: Injector | undefined;

/** The injector of the sidebar on screen, in which the cards are drawn. */
export function providePersonActivityCards(injector: Injector): void {
  owner = injector;
}

/** Fills `container` or changes what it shows; without `input` it empties it. */
export function updatePersonActivityCard(
  container: HTMLElement,
  input?: CardValue,
  onPosition?: () => void,
): void {
  const existing = cards.get(container);
  if (input === undefined) {
    existing?.dispose();
  } else if (existing) {
    existing.state.set(input);
  } else {
    if (!owner) {
      throw new Error("No sidebar has provided the injector of the person cards.");
    }
    const state = signal(input);
    const unmount = mountPersonActivityCard(
      container,
      () => {
        const value = state();
        return "read" in value ? value.read : value;
      },
      owner,
      onPosition,
    );
    cards.set(container, {
      state,
      dispose: () => {
        cards.delete(container);
        unmount();
      },
    });
  }
}
