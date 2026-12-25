/**
 * Runs the original ui/src tests of the template creator, which mock the toast module and so cannot
 * run with `ng test`. The creator itself is used unchanged, with the substitutes of this package.
 * `pnpm exec vitest run --config src/app/pages/templates/creator/testing/source-tests.config.mjs`.
 */
import base from "../../../chat/send-engine/testing/source-tests.config.mjs";

export default {
  ...base,
  test: {
    ...base.test,
    include: ["creator-flow", "creator-owner"].map(
      (file) => `ui/src/pages/templates/${file}.test.ts`,
    ),
  },
};
