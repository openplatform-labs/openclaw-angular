import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";

/** Test support only. What the login page needs and jsdom lacks: Carbon's and that of the toasts. */
export function prepareLoginDom(): void {
  prepareJsdomForCarbon();
  const element = HTMLElement.prototype as Partial<HTMLElement>;
  element.showPopover ??= () => undefined;
  element.hidePopover ??= () => undefined;
}
