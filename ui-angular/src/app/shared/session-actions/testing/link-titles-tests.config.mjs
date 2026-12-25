/**
 * Runs the original tests of SessionLinkTitler, which this package uses unchanged:
 * `pnpm exec vitest run --config src/app/shared/session-actions/testing/link-titles-tests.config.mjs`.
 * The suite "producer-owned session titles" renders Solid references and is not run;
 * ../links/session-link-titles.spec.ts covers how links register here.
 */
import base from "../../../pages/chat/send-engine/testing/source-tests.config.mjs";

export default {
  ...base,
  test: {
    ...base.test,
    include: ["ui/src/components/session-link-titling.test.ts"],
    testNamePattern: /^SessionLinkTitler /u,
  },
};
