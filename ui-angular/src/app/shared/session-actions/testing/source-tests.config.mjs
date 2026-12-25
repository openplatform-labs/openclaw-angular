/**
 * Runs the original ui/src tests of the session operations that `ng test` cannot run, because they
 * mock a module, spy on an export or answer a dialog. ../source.spec.ts runs the others.
 * `pnpm exec vitest run --config src/app/shared/session-actions/testing/source-tests.config.mjs`.
 */
import path from "node:path";
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "session-menu-work",
  "session-organizer-archive",
  "session-organizer-batch-mutations",
  "session-workspace-recovery",
];

export default {
  ...base,
  test: {
    ...base.test,
    setupFiles: [
      ...base.test.setupFiles,
      path.join(import.meta.dirname, "confirm-dialog-dom.setup.ts"),
    ],
    include: files.map((file) => `ui/src/components/${file}.test.ts`),
  },
};
