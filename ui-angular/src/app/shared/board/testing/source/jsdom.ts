/**
 * Test support only, before test-helpers/dom.setup.ts of ui/src: that file adds what an older jsdom
 * did not have, and this one of the newer jsdom only knows the mouse.
 */
if (typeof Element !== "undefined") {
  for (const name of ["setPointerCapture", "hasPointerCapture", "releasePointerCapture"]) {
    Reflect.deleteProperty(Element.prototype, name);
  }
  // Browsers write the property to the attribute.
  Object.defineProperty(HTMLElement.prototype, "inert", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("inert");
    },
    set(this: HTMLElement, value: unknown) {
      this.toggleAttribute("inert", Boolean(value));
    },
  });
}
