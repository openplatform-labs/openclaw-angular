import path from "node:path";
import { createCompilerHost, NgtscProgram, readConfiguration } from "@angular/compiler-cli";
import { projectRoot } from "../../../../../scripts/import-graph.mjs";

const application = path.join(projectRoot, "src/app") + path.sep;

/**
 * A Vite plugin with the components of these files and all that they import from src/app, compiled
 * as the build does. Vitest itself cannot compile their templates and inputs.
 */
export async function compiledComponents(rootNames) {
  const { options } = readConfiguration(path.join(projectRoot, "tsconfig.app.json"));
  Object.assign(options, {
    noEmit: false,
    inlineSourceMap: true,
    inlineSources: true,
    rewriteRelativeImportExtensions: false,
  });
  const program = new NgtscProgram(rootNames, options, createCompilerHost({ options }));
  await program.loadNgStructureAsync();
  const { transformers } = program.compiler.prepareEmit();
  const typescript = program.getTsProgram();
  const modules = new Map();
  for (const file of typescript.getSourceFiles()) {
    if (!file.isDeclarationFile && file.fileName.startsWith(application)) {
      const keep = (_name, text) => modules.set(file.fileName, text);
      typescript.emit(file, keep, undefined, false, transformers);
    }
  }
  return {
    name: "compiled-components",
    enforce: "pre",
    load: (id) => modules.get(id.split("?", 1)[0]),
  };
}
