import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { resolveTransientContainer } from "@ui/components/transient-container.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";

export type NativeLinkMenuAction = "inline" | "external" | "copy";

/** An element that shows the menu at a point of the window. */
export type NativeLinkMenu = HTMLElement;

export type NativeLinkMenuView = {
  x: number;
  y: number;
  /** Gets the focus back when the menu closes. */
  trigger: HTMLAnchorElement;
  /** The view closes itself first. */
  onAction(action: NativeLinkMenuAction): void;
  onClose(): void;
};

type CreateMenu = (view: NativeLinkMenuView) => NativeLinkMenu;

let createMenu: CreateMenu | undefined;

/** Called once by the shell with the Angular view of the menu. */
export function registerNativeLinkMenuView(create: CreateMenu): () => void {
  createMenu = create;
  return () => {
    if (createMenu === create) {
      createMenu = undefined;
    }
  };
}

/**
 * Substitute for ui/src/components/native-link-menu.runtime.ts. Without a view it throws, which
 * native-link-routing.ts reports; the link itself is left alone.
 */
export function mountNativeLinkMenu(options: {
  path: EventTarget[];
  anchor: HTMLAnchorElement;
  url: URL;
  x: number;
  y: number;
  close: (expected: NativeLinkMenu) => void;
  openExternal: () => void;
  openInline: () => void;
}): NativeLinkMenu | null {
  if (!createMenu) {
    throw new Error("The native link menu view is not registered.");
  }
  const container = resolveTransientContainer(options.path, options.anchor.ownerDocument);
  if (!container?.isConnected) {
    return null;
  }
  const { x, y, anchor, url } = options;
  const menu = createMenu({
    x,
    y,
    trigger: anchor,
    onClose: () => options.close(menu),
    onAction: (action) => {
      if (action === "copy") {
        void copyToClipboard(url.href).then((copied) =>
          showToast({
            severity: copied ? "success" : "error",
            message: t(copied ? "common.copied" : "common.copyFailed"),
          }),
        );
      } else if (action === "inline") {
        options.openInline();
      } else {
        options.openExternal();
      }
    },
  });
  container.append(menu);
  return menu;
}
