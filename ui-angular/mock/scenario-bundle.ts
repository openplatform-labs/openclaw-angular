import { mkdir, readFile, rename } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';

const mockRoot = import.meta.dirname;
const repoRoot = path.resolve(mockRoot, '../..');
const entryPoint = path.join(repoRoot, 'scripts/control-ui-mock-dev.ts');
const outfile = path.join(mockRoot, '.cache/scenarios.mjs');
const entryMarker = '\nconst options = parseArgs(process.argv.slice(2));\n';

type Next = (error?: unknown) => void;
export type Middleware = (req: IncomingMessage, res: ServerResponse, next: Next) => void;
type ScenarioOptions = {
  allowedHosts: string[];
  fixture?: string;
  host: string;
  operatorScopes?: string[];
  port: number;
};
type Scenario = {
  controlUiTabs?: unknown[];
  controlUiWidgetKinds?: unknown[];
  featureMethods?: string[];
  methodResponses?: Record<string, unknown>;
  nativePlugins?: readonly unknown[];
  openclawIdEnabled?: boolean;
  operatorScopes?: string[];
  sessionKey?: string;
};
type VitePluginSubset = {
  configureServer(server: {
    middlewares: { use(pathOrHandler: string | Middleware, handler?: Middleware): void };
  }): void;
};
export type ScenarioModule = {
  parseArgs(args: string[]): ScenarioOptions;
  createChatPickerScenario(fixture?: string): Promise<Scenario>;
  createMockGatewayPlugin(
    scenario: Scenario,
    fixture?: string,
  ): Promise<VitePluginSubset & { transformIndexHtml(html: string): string }>;
  createChatAttachmentFixturePlugin(): VitePluginSubset;
};

// The upstream script starts a Vite server for the Solid UI when it is loaded.
// Keep its scenario builders, drop that entry point, and leave out the modules
// that only serve the Solid build.
const reuseScenarios: Plugin = {
  name: 'reuse-control-ui-mock-scenarios',
  setup(builder) {
    const stub = (filter: RegExp, contents: string) => {
      const namespace = `stub:${filter.source}`;
      builder.onResolve({ filter }, (args) => ({ path: args.path, namespace }));
      builder.onLoad({ filter: /.*/, namespace }, () => ({ contents, loader: 'js' }));
    };
    stub(
      /^vite$|\/vite\.config\.ts$|\/plugins-build-solid\.js$|\/control-ui-plugin-fixture\.ts$/,
      'module.exports = {};',
    );
    stub(
      /^@noble\/ed25519$|control-ui-solid(\.ts|\.js)?$|^@solidjs\/signals$|^execa$/,
      'module.exports = {};',
    );
    stub(
      /\/control-ui-pane-runtime\.test-support\.ts$/,
      'export const createControlUiPaneRuntimeTestAdapterScript = () => "";',
    );
    stub(/^virtual:openclaw-control-ui-locale\//, 'module.exports = {};');

    builder.onLoad({ filter: /\.ts$/, namespace: 'file' }, async ({ path: file }) => {
      if (file.includes('/node_modules/')) {
        return undefined;
      }
      let contents = await readFile(file, 'utf8');
      if (file === entryPoint) {
        const [library, entry, ...rest] = contents.split(entryMarker);
        if (library === undefined || entry === undefined || rest.length > 0) {
          throw new Error(`Cannot find the entry point of ${entryPoint}; update entryMarker.`);
        }
        contents = `${library}\nexport { parseArgs, createChatPickerScenario, createMockGatewayPlugin, createChatAttachmentFixturePlugin };\n`;
      }
      // Paths stay relative to the source file, packages resolve from this folder.
      return {
        contents: contents
          .replaceAll('createRequire(import.meta.url)', 'createRequire(mockBundleUrl)')
          .replaceAll('import.meta.dirname', JSON.stringify(path.dirname(file)))
          .replaceAll('import.meta.url', JSON.stringify(pathToFileURL(file).href)),
        loader: 'ts',
      };
    });
  },
};

export async function loadScenarioModule(): Promise<ScenarioModule> {
  await mkdir(path.dirname(outfile), { recursive: true });
  // Several mocks may start at the same time.
  const written = `${outfile}.${process.pid}.mjs`;
  await build({
    entryPoints: [entryPoint],
    outfile: written,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    logLevel: 'error',
    nodePaths: [path.join(mockRoot, 'node_modules')],
    external: [
      'esbuild',
      'playwright',
      '@openclaw/fs-safe',
      '@openclaw/proc-safe',
      '@noble/hashes',
    ],
    banner: {
      js: 'import { createRequire as mockCreateRequire } from "node:module";\nconst mockBundleUrl = import.meta.url;\nconst require = mockCreateRequire(mockBundleUrl);',
    },
    plugins: [reuseScenarios],
  });
  await rename(written, outfile);
  const loaded: ScenarioModule = await import(pathToFileURL(outfile).href);
  return loaded;
}

export const defaultPort = 18989;
