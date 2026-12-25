import type { IconName } from "../../../../shared/ui/icons";

/** A row that does something. The view shows `text` and `note` when they are there. */
export interface PlusMenuItem {
  readonly kind: "item";
  readonly id: string;
  /** The accessible name, and what is shown without `text`. */
  readonly label: string;
  readonly text?: string;
  /** A second, quiet line. */
  readonly note?: string;
  readonly icon?: IconName;
  /** Instead of the icon. */
  readonly emoji?: string;
  /** Shows the picture of this plugin, and the icon while there is none. */
  readonly pluginId?: string;
  /** Not undefined for a row with a switch. */
  readonly checked?: boolean;
  /** The app that is searched, or a skill that the session has already. */
  readonly selected?: boolean;
  /** One of several, of which only the `selected` one is in use. */
  readonly choice?: boolean;
  /** Quiet text at the end. */
  readonly detail?: string;
  /** Leads to another view of the menu. */
  readonly opens?: boolean;
  readonly disabled?: boolean;
  /** Why it is disabled, as the title of the row. */
  readonly reason?: string;
  readonly danger?: boolean;
  /** A link. Choosing it closes the menu, and `select` goes there inside the application. */
  readonly href?: string;
}

/** An MCP server: a row that shows its tools, with a switch of its own. */
export interface PlusMenuServer {
  readonly kind: "server";
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  /** Says that the server is on and does not work. */
  readonly attention: string | undefined;
  /** Undefined when the tools cannot be shown. */
  readonly expanded: boolean | undefined;
  readonly disabled: boolean;
  readonly reason: string | undefined;
  toggle(): void;
}

export type PlusMenuEntry =
  | PlusMenuItem
  | PlusMenuServer
  | { readonly kind: "divider"; readonly id: string }
  /** A heading with a value at its end. */
  | {
      readonly kind: "section";
      readonly id: string;
      readonly title: string;
      readonly value?: string;
    }
  | {
      readonly kind: "message";
      readonly id: string;
      readonly text: string;
      readonly role?: "status" | "alert";
      /** Something is wrong, and the menu can still be used. */
      readonly warning?: boolean;
      /** What a server reported, behind a control that unfolds it. */
      readonly details?: string;
      readonly action?: { readonly label: string; run(): void };
    }
  /** Rows without content. `label` is announced. */
  | { readonly kind: "skeleton"; readonly id: string; readonly label: string }
  | {
      readonly kind: "search";
      readonly id: string;
      readonly label: string;
      readonly query: string;
      change(query: string): void;
    }
  | {
      readonly kind: "group";
      readonly id: string;
      /** Set for a part of the menu that is a region of its own. */
      readonly label?: string;
      /** Scrolls on its own, so that what is above and below it stays visible. */
      readonly scrolls: boolean;
      readonly items: readonly PlusMenuEntry[];
    };

export const item = (
  id: string,
  label: string,
  options: Omit<PlusMenuItem, "kind" | "id" | "label"> = {},
): PlusMenuItem => ({ kind: "item", id, label, ...options });

export const divider = (id: string): PlusMenuEntry => ({ kind: "divider", id });

export const section = (id: string, title: string, value?: string): PlusMenuEntry => ({
  kind: "section",
  id,
  title,
  value,
});

export const message = (
  id: string,
  text: string,
  role?: "status" | "alert",
): Extract<PlusMenuEntry, { kind: "message" }> => ({ kind: "message", id, text, role });

export const group = (id: string, items: readonly PlusMenuEntry[]): PlusMenuEntry => ({
  kind: "group",
  id,
  scrolls: false,
  items,
});

export const scrollGroup = (
  id: string,
  items: readonly PlusMenuEntry[],
  label?: string,
): PlusMenuEntry => ({ kind: "group", id, scrolls: true, items, label });

export const backItem = (title: string, text?: string): PlusMenuItem =>
  item("back", title, { icon: "chevronLeft", text });

/** A switch. `disabledReason` disables it. */
export const toggleItem = (
  id: string,
  label: string,
  options: {
    readonly checked: boolean;
    readonly disabled: boolean;
    readonly reason?: string | null;
    readonly icon?: IconName;
    readonly emoji?: string;
  },
): PlusMenuItem => ({ kind: "item", id, label, ...options, reason: options.reason ?? undefined });

/** Every row in the order on screen, also those in groups. */
export const flattenEntries = (
  entries: readonly PlusMenuEntry[],
): readonly Exclude<PlusMenuEntry, { kind: "group" }>[] =>
  entries.flatMap((entry) => (entry.kind === "group" ? flattenEntries(entry.items) : [entry]));
