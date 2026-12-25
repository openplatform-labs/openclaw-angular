import type { Signal } from "@angular/core";

/** The open list that the arrow keys move in while the caret stays in the text. */
export type ComposerListbox = {
  readonly id: string;
  readonly activeOptionId: string | null;
  readonly activeOptionLabel: string | null;
};

export type ComposerMenuCause =
  /** The text changed. "typed-at" when the change was an "@". */
  | "typed"
  | "typed-at"
  /** The caret moved: with a pointer or by a script, or with an arrow key, Home or End. */
  | "selection"
  | "caret-key";

/** The menus for emoji, people, skills and commands. Implemented by the composer menus unit. */
export interface ComposerMenus {
  readonly listbox: Signal<ComposerListbox | null>;
  /** Escape closes a list of people, skills or commands, and does not stop the run. */
  readonly ownsEscape: Signal<boolean>;
  /** A chosen skill is about to be inserted. */
  readonly inserting: Signal<boolean>;
  /** The pictures of the people that were chosen, by profile, for the chips in the text. */
  readonly avatarUrls?: ReadonlyMap<string, string>;
  /** Nothing can be sent: a skill is being inserted, or the open list of skills is loading. */
  readonly blocksSubmit: Signal<boolean>;

  /** Emoji and people. They come before goal mode. True means that the key was used. */
  inlineKeydown(event: KeyboardEvent): boolean;
  /** Skills and commands. Asked only while connected and outside goal mode. */
  commandKeydown(event: KeyboardEvent): boolean;
  /** Completes ":name:". Called before the text changes, and not during a composition. */
  beforeInput(event: InputEvent): void;
  keyup(event: KeyboardEvent): void;
  /** In goal mode only the emoji list may open. */
  update(textarea: HTMLTextAreaElement, cause: ComposerMenuCause, goalMode: boolean): void;
  close(menus: { mention?: boolean; emoji?: boolean }): void;
  /** A sent command left an empty draft. */
  reset(): void;
}

/** A text that a task of the assistant offers for the draft. */
export interface ComposerProposal {
  readonly open: Signal<boolean>;
  /** False when it could not be put into the text. */
  accept(textarea: HTMLTextAreaElement): boolean;
  dismiss(): void;
  /** The draft is no longer the text that was accepted. */
  clearAccepted(): void;
}
