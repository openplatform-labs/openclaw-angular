import { t } from "@ui/i18n/index.ts";

export type ThreadMenuAction = {
  label: string;
  ariaLabel?: string;
  disabled?: boolean;
  tooltip?: string;
  /** An item that asks first needs this class on the element around its button. */
  className?: string;
  /** `event.currentTarget` must be the item's button. `label` is where a copy result is shown. */
  onClick: (event: Event, label?: HTMLSpanElement) => void;
};

export type ThreadMenuRequest = {
  actions: readonly ThreadMenuAction[];
  /** Append the menu to it, so that it stays above a dialog. */
  parent: Element;
  /** Point of the window where the menu opens. The caller moves it back into the window. */
  x: number;
  y: number;
  ariaLabel: string;
};

export type MountedThreadMenu = {
  /** The menu, already in the document and positioned with `left` and `top`. */
  element: HTMLElement;
  /** Gets the focus: the first item that is not disabled. */
  firstButton?: HTMLElement;
  dispose(): void;
};

type MountMenu = (request: ThreadMenuRequest) => MountedThreadMenu;

let mountMenu: MountMenu | undefined;

/** Called once by the chat routes with the Angular menu of a message. */
export function registerThreadMenuView(mount: MountMenu): () => void {
  mountMenu = mount;
  return () => {
    if (mountMenu === mount) {
      mountMenu = undefined;
    }
  };
}

/** Substitute for ui/src/pages/chat/components/chat-thread-menu.tsx. */
export function mountThreadMenu(
  actions: readonly ThreadMenuAction[],
  parent: Element,
  x: number,
  y: number,
): MountedThreadMenu {
  if (!mountMenu) {
    throw new Error("The message menu view is not registered.");
  }
  return mountMenu({ actions, parent, x, y, ariaLabel: t("chat.messages.actions") });
}
