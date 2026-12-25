/**
 * Runs the original ui/src tests of the page state that `ng test` cannot run, because they import
 * Solid, mock modules or spy on exports. pane-source.spec.ts runs the others. From ui-angular:
 * `pnpm exec vitest run --config src/app/pages/chat/pane/testing/source-tests.config.mjs`.
 */
import base from "../../send-engine/testing/source-tests.config.mjs";

const files = ["chat-state", "chat-state-queued-edit", "chat-run-publication"];

/** These two watch the run fields with Solid effects. pane-state.spec.ts checks the same here. */
const SOLID_ONLY = [
  "publishes a pending run projection when an unrelated pane commit consumes its frame",
  "publishes run fields once per frame while preserving synchronous state and terminal ordering",
];

export default {
  ...base,
  test: {
    ...base.test,
    include: files.map((file) => `ui/src/pages/chat/${file}.test.ts`),
    testNamePattern: new RegExp(`^(?!.*(?:${SOLID_ONLY.join("|")}))`, "u"),
  },
};
