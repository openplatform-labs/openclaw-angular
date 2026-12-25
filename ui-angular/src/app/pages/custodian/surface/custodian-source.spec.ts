import { describe } from "vitest";

// The neutral modules are used unchanged. Their own tests also run against this build.
describe("custodian wizard step", async () => {
  await import("@ui/pages/custodian/custodian-wizard-step.test.ts");
});
describe("custodian structured question", async () => {
  await import("@ui/pages/custodian/structured-question.test.ts");
});
