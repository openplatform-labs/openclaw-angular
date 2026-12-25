import type { FloatingContent } from "../../floating/floating-content";
import type { MenuEntry, MenuItem, MenuItemContext } from "../../floating/menu-types";
import type { SessionMenuEntry, SessionMenuItem } from "./session-menu.types";

type Special = Extract<
  SessionMenuEntry,
  { kind: "message" | "search" | "communication" | "appearance" | "custom-snooze" }
>;

/** What `app-menu` cannot draw by itself: a component or a template for each of these. */
export type SessionMenuViews = {
  readonly [Kind in Special["kind"]]: (
    entry: Extract<Special, { readonly kind: Kind }>,
  ) => FloatingContent;
} & {
  /** The row of a person or an agent, with the avatar. */
  readonly owner: (item: SessionMenuItem) => FloatingContent<MenuItemContext>;
  /** The arrow of a row that leads to another page of the compact menu. */
  readonly page: FloatingContent<MenuItemContext>;
};

/** Turns the model of a session menu into the entries of `app-menu`, submenus included. */
export function drawSessionMenu(
  entries: readonly SessionMenuEntry[],
  views: SessionMenuViews,
): readonly MenuEntry[] {
  return entries.map((entry): MenuEntry => {
    switch (entry.kind) {
      case "separator":
      case "heading":
        return entry;
      case "message":
        return { kind: "content", id: entry.id, content: views.message(entry) };
      case "search":
        return { kind: "content", id: entry.id, content: views.search(entry) };
      case "communication":
        return { kind: "content", id: entry.id, content: views.communication(entry) };
      case "appearance":
        return { kind: "content", id: entry.id, content: views.appearance(entry) };
      case "custom-snooze":
        return { kind: "content", id: entry.id, content: views["custom-snooze"](entry) };
      case "item":
      case undefined:
        return drawItem(entry, views);
      default:
        return entry satisfies never;
    }
  });
}

function drawItem(entry: SessionMenuItem, views: SessionMenuViews): MenuItem {
  const { children, owner, page, ...item } = entry;
  return {
    ...item,
    ...(owner ? { content: views.owner(entry) } : {}),
    ...(page ? { details: views.page } : {}),
    ...(children ? { children: () => drawSessionMenu(children(), views) } : {}),
  };
}
