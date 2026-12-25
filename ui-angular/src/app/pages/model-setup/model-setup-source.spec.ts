/**
 * Runs the original tests of the page against the components of this folder. Others are rewritten
 * here, because they use Solid themselves or look for markup of their own: rpc.test.ts and
 * model-setup-{refresh,reconnect,discovery}.test.ts are the specs of the same names, view.test.ts
 * is view/model-setup-view.spec.ts, and provider-picker.browser.test.ts is
 * view/provider-picker.spec.ts.
 */
import { afterEach, beforeEach, describe } from "vitest";
import { disposeSetup, prepareSetupDom, useNativeControls } from "./testing/native-controls";

prepareSetupDom();
beforeEach(useNativeControls);
afterEach(disposeSetup);

const sourceTests = {
  activation: () => import("@ui/pages/model-setup/model-setup-activation.test.ts"),
  "first-run": () => import("@ui/pages/model-setup/model-setup-first-run.test.ts"),
  "gateway-owner": () => import("@ui/pages/model-setup/model-setup-gateway-owner.test.ts"),
  page: () => import("@ui/pages/model-setup/model-setup-page.test.ts"),
};

for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}
