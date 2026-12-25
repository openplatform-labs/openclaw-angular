/**
 * Runs the original ui/src tests of the modules that the pages for access and roles use unchanged.
 * `ng test` cannot run them: two reach modules of the Gateway or Node, and the rest go with them.
 * `pnpm exec vitest run --config src/app/pages/access/testing/source-tests.config.mjs`.
 */
import base from "../../chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "access/access-host",
  "access/node-commands",
  "access/nodes",
  "access/owner-signing",
  "access/people-error",
  "access/people-format",
  "access/people-roles",
  "access/sandbox-setup",
  "roles/role-catalog",
];

export default {
  ...base,
  test: { ...base.test, include: files.map((file) => `ui/src/pages/${file}.test.ts`) },
};
