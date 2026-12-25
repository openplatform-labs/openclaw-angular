import { ToastHostElement } from "../../../../core/toasts/toast-host.element";

/**
 * Test support only: writes toasts into the host at once, with the classes that the ui/src tests
 * look for.
 */
const toasts = Object.getOwnPropertyDescriptor(ToastHostElement.prototype, "toasts");
if (!toasts?.set) {
  throw new Error("The toast host has no writable toasts");
}
const write = toasts.set;
const part = (name: string, text: string) => {
  const element = document.createElement("p");
  element.className = `app-toast__${name}`;
  element.textContent = text;
  return element;
};
Object.defineProperty(ToastHostElement.prototype, "toasts", {
  ...toasts,
  set(this: ToastHostElement, entries: ToastHostElement["toasts"]) {
    write.call(this, entries);
    this.replaceChildren(
      ...entries.map(({ options }) => {
        const toast = document.createElement("div");
        toast.className = "app-toast";
        toast.role = options.severity === "error" ? "alert" : "status";
        toast.dataset["active"] = "true";
        toast.append(part("message", options.message));
        if (options.description) {
          toast.append(part("description", options.description));
        }
        return toast;
      }),
    );
  },
});

// jsdom has no popovers.
ToastHostElement.prototype.showPopover ??= () => undefined;
ToastHostElement.prototype.hidePopover ??= () => undefined;
