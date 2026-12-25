/**
 * Test support only: what jsdom does not have, as in ui/src/test-helpers/dom.setup.ts. That file
 * itself replaces a module, which the test builder of Angular cannot do. Import it first.
 */
import "../../../pages/chat/testing/observers.setup";
import { prepareJsdomForBrand } from "../../../shared/brand/testing/browser";

prepareJsdomForBrand();
Element.prototype.scrollIntoView ??= () => undefined;
Element.prototype.checkVisibility ??= function (this: Element) {
  return getComputedStyle(this).display !== "none";
};
