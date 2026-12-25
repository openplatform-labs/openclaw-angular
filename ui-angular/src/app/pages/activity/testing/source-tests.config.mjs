/**
 * Runs the original ui/src tests of the activity controller. `ng test` cannot run them, because
 * they spy on exports of a module.
 * `pnpm exec vitest run --config src/app/pages/activity/testing/source-tests.config.mjs`.
 */
import base from "../../chat/send-engine/testing/source-tests.config.mjs";

export default {
  ...base,
  test: { ...base.test, include: ["ui/src/pages/activity/session-activity-controller.test.ts"] },
};
