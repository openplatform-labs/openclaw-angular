/**
 * Runs the original ui/src tests of the OpenClaw ID modules that this feature uses unchanged.
 * `ng test` cannot run them: some reach modules of the Gateway or Node, and the rest go with them.
 * `pnpm exec vitest run --config src/app/features/openclaw-id/account/testing/source-tests.config.mjs`.
 */
import base from "../../../../pages/chat/send-engine/testing/source-tests.config.mjs";

const files = [
  "components/openclaw-id/owner-alert-link",
  "lib/openclaw-id/browser-sign-out",
  "lib/openclaw-id/device-key",
  "lib/openclaw-id/link",
  "lib/openclaw-id/link-profile",
  "lib/openclaw-id/link-steps",
  "lib/openclaw-id/member-welcome",
  "lib/openclaw-id/native-membership",
  "lib/openclaw-id/onepassword-save",
  "lib/openclaw-id/open-browser-approval",
  "lib/openclaw-id/owner-approval",
  "lib/openclaw-id/owner-approval-lifetime",
  "lib/openclaw-id/owner-devices",
  "lib/openclaw-id/rebind",
  "lib/openclaw-id/remote-sign-out",
  "lib/openclaw-id/same-origin-window",
  "lib/openclaw-id/ui-error",
];

export default {
  ...base,
  test: { ...base.test, include: files.map((file) => `ui/src/${file}.test.ts`) },
};
