import type { IconName } from "../../../shared/ui/icons";

/** A person as the avatar next to a name shows them. */
export type ComposerMenuPerson = {
  readonly profileId: string;
  readonly name: string;
  readonly avatarUrl: string | undefined;
};

export type ComposerOptionIcon =
  | { readonly kind: "icon"; readonly name: IconName }
  | { readonly kind: "emoji"; readonly text: string }
  | { readonly kind: "person"; readonly person: ComposerMenuPerson };

/** The name of an option. `match` is the part that was typed, which is highlighted. */
export type ComposerOptionName = {
  readonly before: string;
  readonly match: string;
  readonly after: string;
};

/**
 * One row of a list that the composer opens. The focus stays in the text: a view reports the
 * pointer through `hover` and `select`, and shows `active`, which the arrow keys move.
 * Port of `renderComposerMenuOption` in ui/src/pages/chat/components/chat-composer-menu.tsx.
 */
export interface ComposerMenuOption {
  readonly id: string;
  readonly active: boolean;
  /** The value in use now. */
  readonly current: boolean;
  /** Pressing the pointer on the row must not take the focus from the text. */
  readonly keepsFocus: boolean;
  readonly icon: ComposerOptionIcon | null;
  readonly name: ComposerOptionName;
  /** What a command takes, such as "<title>". */
  readonly args: string | undefined;
  readonly description: string | undefined;
  /** The value in use of a command that sets one. */
  readonly value: string | undefined;
  /** Choosing it opens another list. */
  readonly opensChoices: boolean;
  select(): void;
  hover(): void;
}

export type ComposerMenuGroup = {
  readonly key: string;
  readonly heading: string;
  readonly options: readonly ComposerMenuOption[];
};

/** What every list has. `revision` changes when the rows do, so the view can keep one visible. */
export interface ComposerMenuList {
  readonly listboxId: string;
  readonly label: string;
  readonly activeId: string | null;
  readonly revision: unknown;
}

export const plainName = (text: string): ComposerOptionName => ({
  before: text,
  match: "",
  after: "",
});

/** Highlights the start of `name` if it is what was typed. */
export function matchedName(name: string, query: string, before = ""): ComposerOptionName {
  const length = name.toLowerCase().startsWith(query.toLowerCase()) ? query.length : 0;
  return length === 0
    ? plainName(`${before}${name}`)
    : { before, match: name.slice(0, length), after: name.slice(length) };
}

export const optionText = ({ before, match, after }: ComposerOptionName): string =>
  `${before}${match}${after}`;

export function menuOption(
  option: Pick<ComposerMenuOption, "id" | "active" | "name" | "select" | "hover"> &
    Partial<ComposerMenuOption>,
): ComposerMenuOption {
  return {
    current: false,
    keepsFocus: true,
    icon: null,
    args: undefined,
    description: undefined,
    value: undefined,
    opensChoices: false,
    ...option,
  };
}
