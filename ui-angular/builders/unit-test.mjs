import { createBuilder } from "@angular-devkit/architect";
import { executeUnitTestBuilder } from "@angular/build";
import { writeSubstituteTypes } from "../scripts/prepare/substitute-types.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

export default createBuilder((options, context) =>
  executeUnitTestBuilder(
    // The substitutes may have changed since `pnpm prepare:ui`.
    { ...options, setupFiles: [writeSubstituteTypes(), ...(options.setupFiles ?? [])] },
    context,
    { codePlugins: [repoSourcesPlugin()] },
  ),
);
