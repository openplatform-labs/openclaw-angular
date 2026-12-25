import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "esbuild";

const mockRoot = import.meta.dirname;

/** Builds one module of the repository. Node cannot import it, because its imports end in .js. */
export async function bundleSource(
  entry: string,
  name: string,
  plugins: Plugin[] = [],
): Promise<string> {
  const outfile = path.join(mockRoot, ".cache", name);
  await mkdir(path.dirname(outfile), { recursive: true });
  // Several mocks may start at the same time.
  const written = `${outfile}.${process.pid}.mjs`;
  await build({
    entryPoints: [path.resolve(mockRoot, "../..", entry)],
    outfile: written,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node24",
    logLevel: "error",
    nodePaths: [path.join(mockRoot, "node_modules")],
    plugins,
  });
  await rename(written, outfile);
  return pathToFileURL(outfile).href;
}
