/**
 * Runs the original ui/src composer tests that `ng test` cannot run, because they spy on module
 * exports or need Node built-ins. composer-source.spec.ts runs the others. Run them with
 * `pnpm test:source:composer`.
 */
import base from "../../send-engine/testing/source-tests.config.mjs";

const files = [
  "composer-interrupted-readiness",
  "composer-microphone-picker",
  "composer-persistence-restore",
  "composer-private-initialization",
  "composer-unverified-boundaries",
  "composer-unverified-client-transition",
  "composer-unverified-cold-owner",
  "composer-unverified-owner",
  "composer-unverified-replacement",
  "composer-unverified-route",
  "creation-composer-handoff",
];

export default {
  ...base,
  test: { ...base.test, include: files.map((file) => `ui/src/pages/chat/${file}.test.ts`) },
};
