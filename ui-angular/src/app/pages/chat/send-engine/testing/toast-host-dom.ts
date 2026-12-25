import { ToastHostElement } from "../../../../core/toasts/toast-host.element";

/**
 * Test support only: writes toasts into the host as text, where the ui/src tests look for them.
 */
const toasts = Object.getOwnPropertyDescriptor(ToastHostElement.prototype, "toasts");
if (!toasts?.set) {
  throw new Error("The toast host has no writable toasts");
}
const write = toasts.set;
Object.defineProperty(ToastHostElement.prototype, "toasts", {
  ...toasts,
  set(this: ToastHostElement, entries: ToastHostElement["toasts"]) {
    write.call(this, entries);
    this.replaceChildren(
      ...entries.flatMap(({ options }) => [options.message, " ", options.description ?? "", "\n"]),
    );
  },
});

// jsdom has no popovers.
ToastHostElement.prototype.showPopover ??= () => undefined;
ToastHostElement.prototype.hidePopover ??= () => undefined;
