/**
 * Runs the original ui/src test that `ng test` cannot run, because it spies on a module export.
 * sidebar-source.spec.ts runs the others.
 */
import base from "../../../../pages/chat/send-engine/testing/source-tests.config.mjs";

export default {
  ...base,
  test: {
    ...base.test,
    include: ["ui/src/components/session-data-controller.event-refresh.test.ts"],
  },
};
