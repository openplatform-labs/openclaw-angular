import { inject } from "vitest";
import { setSharedControlUiE2eServerBaseUrl } from "../../../../../../../ui/src/test-helpers/control-ui-e2e-shared-preview.ts";

setSharedControlUiE2eServerBaseUrl(
  inject("controlUiE2eServerBaseUrl"),
  { buildId: "mock", version: "2026.7.10" },
  [],
);

// The tests read pictures from the working folder, which is that of the repository for them.
process.chdir(new URL("../../../../../../../", import.meta.url).pathname);
