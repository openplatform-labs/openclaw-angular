import { createHash } from "node:crypto";
import path from "node:path";
import { repoRoot } from "../scripts/import-graph.mjs";

const RENDERER = path.join(repoRoot, "packages/mermaid-renderer");
const FRAME = path.join(RENDERER, "src/frame.js");
const PELE = path.join(RENDERER, "src/pele.min.ts");
const PELE_URL = path.join(RENDERER, "src/pele-script-url.ts");
const NOTICE = path.join(RENDERER, "native/NOTICE.txt");
const SCRIPT_ELEMENT_MARKUP = /<!--|<\/?script/iu;

/**
 * Does for esbuild what packages/mermaid-renderer/vite-plugin.ts does for Vite: the two scripts of
 * the opaque frame that draws diagrams become classic scripts of their own, and the renderer gets
 * their addresses.
 *
 * `entryPlugin(file)` returns the plugin that loads `file` as the only entry point. `registry`,
 * from createDiagramScripts(), learns which scripts a finished build has.
 */
export function createDiagramBundles(build, { entryPlugin, registry }) {
  const { absWorkingDir, conditions, mainFields, outdir, target } = build.initialOptions;
  const results = new Map();

  const run = async (name, file, options) => {
    try {
      return await build.esbuild.build({
        absWorkingDir,
        outdir,
        entryPoints: { [name]: file },
        entryNames: "[name]-[hash]",
        bundle: true,
        write: false,
        metafile: true,
        logLevel: "silent",
        ...options,
      });
    } catch (error) {
      if (error && Array.isArray(error.errors)) {
        return { errors: error.errors, warnings: error.warnings };
      }
      throw error;
    }
  };

  async function loadScript(name, file, options) {
    const result = await run(name, file, options);
    const [script] = result.outputFiles ?? [];
    const errors = [...result.errors];
    if (script && SCRIPT_ELEMENT_MARKUP.test(script.text)) {
      errors.push({ text: `${file} cannot be inlined into the document of the diagram frame.` });
    }
    if (errors.length > 0) {
      return { errors, warnings: result.warnings, watchFiles: [file] };
    }
    results.set(file, result);
    const address = JSON.stringify(`./${path.basename(script.path)}`);
    return {
      contents: `export default new URL(${address}, import.meta.url).href;`,
      loader: "js",
      warnings: result.warnings,
      watchFiles: [file],
    };
  }

  build.onStart(() => results.clear());

  build.onEnd(async (result) => {
    if (result.errors.length > 0) {
      return;
    }
    const scripts = [...results.values()];
    registry?.publish(
      build,
      scripts.flatMap(({ outputFiles }) => outputFiles),
    );
    if (registry && scripts.length > 0) {
      const options = { entryNames: "[name]", loader: { ".txt": "copy" } };
      scripts.push(await run("diagram-NOTICE", NOTICE, options));
    }
    for (const { outputFiles, metafile } of scripts) {
      result.outputFiles?.push(...outputFiles);
      if (result.metafile) {
        Object.assign(result.metafile.inputs, metafile.inputs);
        Object.assign(result.metafile.outputs, metafile.outputs);
      }
    }
  });

  /** The module to use for `file`, if it stands for the address of one of the two scripts. */
  return async function load(file, suffix) {
    if (file === PELE_URL) {
      return loadScript("pele", PELE, {
        conditions,
        mainFields,
        target,
        platform: "browser",
        format: "iife",
        minify: true,
        // diagram-NOTICE.txt has the licenses.
        legalComments: "none",
        plugins: [entryPlugin(PELE)],
      });
    }
    // renderer.ts asks for the address of the file as it is, with "?url&no-inline".
    return file === FRAME && suffix
      ? loadScript("frame", FRAME, { loader: { ".js": "copy" } })
      : undefined;
  };
}

/** The scripts of the latest build, for index.html and for the development server. */
export function createDiagramScripts() {
  const builds = new Map();
  const scripts = () => [...builds.values()].flat();
  return {
    publish: (build, files) => {
      if (files.length > 0) builds.set(build, files);
      else builds.delete(build);
    },

    /**
     * The gateway allows exactly the hashes that index.html declares: see
     * computeInlineScriptHashes() in src/gateway/control-ui-csp.ts, which also fixes the spelling.
     */
    declareHashes(html) {
      const files = scripts();
      if (files.length === 0) {
        return html;
      }
      if (files.length !== 2) {
        throw new Error(`Expected two scripts of the diagram renderer, found ${files.length}.`);
      }
      const hashes = files.map(
        ({ contents }) => `sha256-${createHash("sha256").update(contents).digest("base64")}`,
      );
      return html.replace(
        /<\/head>/iu,
        (end) =>
          `<meta name="openclaw-sandbox-script-hashes" content="${hashes.join(" ")}">\n${end}`,
      );
    },

    /** Vite adds a source map to every script it serves, and the hash would no longer match. */
    serve(request, response, next) {
      const name = path.posix.basename(request.url?.split("?", 1)[0] ?? "");
      const script = scripts().find((file) => path.basename(file.path) === name);
      if (!script) {
        next();
        return;
      }
      response.setHeader("Content-Type", "text/javascript; charset=utf-8");
      response.setHeader("Cache-Control", "no-cache");
      response.end(script.contents);
    },
  };
}
