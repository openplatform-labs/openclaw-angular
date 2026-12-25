/**
 * Runs the original tests of the settings form against the components of this folder. Three files
 * are rewritten here, because they look for the original's own markup or spy on a module export:
 * config-form.browser.test.ts, config-form-field-help.browser.test.ts and
 * config-form-draft-lifecycle.test.ts are config-form.spec.ts, config-field-help.spec.ts and
 * config-structured-draft.spec.ts.
 */
import { beforeEach, describe, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { useNativeControls } from "./testing/native-controls";

vi.mock("vitest/browser", () => import("./testing/browser-input"));
prepareJsdomForCarbon();
prepareJsdomForPopovers();
// jsdom has the attributes, but not these properties.
for (const name of ["autocomplete", "spellcheck"] as const) {
  if (name in HTMLInputElement.prototype) continue;
  Object.defineProperty(HTMLInputElement.prototype, name, {
    get(this: HTMLInputElement) {
      const value = this.getAttribute(name);
      return name === "spellcheck" ? value !== "false" : value;
    },
  });
}
beforeEach(useNativeControls);

/** These tests ask for a browser. testing/browser-input.ts does here what they need one for. */
async function asInBrowser(load: () => Promise<unknown>): Promise<void> {
  vi.stubGlobal("__vitest_browser__", true);
  await load();
  vi.unstubAllGlobals();
}

const sourceTests = {
  "array-identity": () => import("@ui/components/config-form-array-identity.test.ts"),
  "array-drafts": () =>
    asInBrowser(() => import("@ui/components/config-form-array-drafts.browser.test.ts")),
  "array-integrity": () => import("@ui/components/config-form-array-integrity.browser.test.ts"),
  "collection-defaults": () =>
    import("@ui/components/config-form-collection-defaults.browser.test.ts"),
  "composition-integrity": () =>
    import("@ui/components/config-form-composition-integrity.browser.test.ts"),
  "copy-on-write": () => import("@ui/components/config-form-copy-on-write.test.ts"),
  constraints: () => import("@ui/components/config-form.constraints.test.ts"),
  "inherited-defaults": () =>
    import("@ui/components/config-form-inherited-defaults.browser.test.ts"),
  integrity: () => import("@ui/components/config-form-integrity.browser.test.ts"),
  "map-integrity": () => import("@ui/components/config-form-map-integrity.browser.test.ts"),
  "map-keys": () => import("@ui/components/config-form-map-keys.browser.test.ts"),
  "nested-array-integrity": () =>
    import("@ui/components/config-form-nested-array-integrity.browser.test.ts"),
  nested: () => import("@ui/components/config-form-nested.browser.test.ts"),
  "rejection-integrity": () =>
    import("@ui/components/config-form-rejection-integrity.browser.test.ts"),
  required: () => import("@ui/components/config-form-required.browser.test.ts"),
  "scalar-integrity": () => import("@ui/components/config-form-scalar-integrity.browser.test.ts"),
  "stored-secret": () => import("@ui/components/config-form-stored-secret.browser.test.ts"),
  "union-integrity": () => import("@ui/components/config-form-union-integrity.browser.test.ts"),
};

for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}
