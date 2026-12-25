import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { context } from "esbuild";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

const attachments = path.join(repoRoot, "ui/src/pages/chat/components");

async function bundleContext(entry, options) {
  return context({
    absWorkingDir: projectRoot,
    outdir: projectRoot,
    entryPoints: { app: entry },
    bundle: true,
    format: "esm",
    splitting: true,
    write: false,
    metafile: true,
    logLevel: "silent",
    plugins: [repoSourcesPlugin({ entry })],
    ...options,
  });
}

for (const [name, dependency] of [
  ["chat-attachment-image", undefined],
  ["chat-attachment-video", "mediabunny"],
]) {
  test(`${name}.ts starts a worker that has its own output file, on every rebuild`, async (t) => {
    const bundle = await bundleContext(path.join(attachments, `${name}.ts`));
    t.after(() => bundle.dispose());
    await bundle.rebuild();
    const { outputFiles, metafile } = await bundle.rebuild();

    const app = outputFiles.find((file) => path.basename(file.path) === "app.js");
    const url = /new URL\("\.\/(worker-[A-Z0-9]{8}\.js)", import\.meta\.url\)/u.exec(app.text)?.[1];
    assert.ok(url, "the source URL is replaced");
    const workers = outputFiles.filter((file) => path.basename(file.path) === url);
    assert.equal(workers.length, 1);
    assert.match(workers[0].text, /addEventListener|onmessage/u);
    assert.doesNotMatch(workers[0].text, /^import /mu);
    const inputs = Object.keys(metafile.outputs[url].inputs);
    assert.ok(inputs.some((input) => input.includes(`${name}.worker.ts`)));
    assert.ok(!dependency || inputs.some((input) => input.includes(`node_modules/${dependency}/`)));
  });
}

test("a module that belongs to the Solid UI fails the build", async (t) => {
  const bundle = await bundleContext(path.join(repoRoot, "ui/src/lib/section-navigation.ts"));
  t.after(() => bundle.dispose());
  await assert.rejects(bundle.rebuild(), /belongs to the Solid UI/u);
});

const FIELDS = `
class Base {
  label = "base";
}
export class Owner extends Base {
  declare label: string;
  readonly gateway = this.sources.gateway;
  readonly #scope: string = this.sources.scope;
  static readonly kind = "owner";
  constructor(private readonly sources: { gateway: string; scope: string }) {
    super();
  }
  read(): string[] {
    return [this.label, this.gateway, this.#scope, Owner.kind];
  }
}
`;

for (const target of [undefined, ["chrome130", "safari17.4"]]) {
  test(`class fields may read parameter properties, for the target ${target ?? "esnext"}`, async (t) => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "repo-sources-"));
    t.after(() => fs.rm(folder, { recursive: true }));
    const entry = path.join(folder, "owner.ts");
    await fs.writeFile(entry, FIELDS);
    const bundle = await bundleContext(entry, { target, sourcemap: "external" });
    t.after(() => bundle.dispose());
    const { outputFiles } = await bundle.rebuild();

    const [map, script] = ["app.js.map", "app.js"].map((name) =>
      outputFiles.find((file) => path.basename(file.path) === name),
    );
    const { Owner } = await import(
      `data:text/javascript;base64,${Buffer.from(script.contents).toString("base64")}`
    );
    assert.deepEqual(new Owner({ gateway: "g", scope: "s" }).read(), ["base", "g", "s", "owner"]);
    assert.deepEqual(JSON.parse(map.text).sourcesContent, [FIELDS]);
  });
}

test("unused files of a package without side effects are left out", async (t) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "repo-sources-"));
  t.after(() => fs.rm(folder, { recursive: true }));
  const entry = path.join(folder, "timeouts.ts");
  await fs.writeFile(
    entry,
    'export { resolveSafeTimeoutDelayMs } from "@openclaw/gateway-client/browser";',
  );
  const bundle = await bundleContext(entry);
  t.after(() => bundle.dispose());
  const { metafile } = await bundle.rebuild();
  const files = Object.keys(metafile.outputs["app.js"].inputs);
  assert.ok(files.some((file) => file.includes("gateway-client/src/timeouts.ts")));
  assert.ok(!files.some((file) => file.includes("session-projection")));
});

test("a page gets only the files of the names that it takes from an index file", async (t) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "repo-sources-"));
  t.after(() => fs.rm(folder, { recursive: true }));
  const files = {
    first: "isGatewayProtocolResponseError",
    second: "createSessionProjection",
  };
  for (const [name, used] of Object.entries(files)) {
    await fs.writeFile(
      path.join(folder, `${name}.ts`),
      `import { ${used} } from "@openclaw/gateway-client/browser"; console.log(${used});`,
    );
  }
  const entry = path.join(folder, "index.ts");
  await fs.writeFile(entry, 'void import("./first.ts"); void import("./second.ts");');
  const bundle = await bundleContext(entry);
  t.after(() => bundle.dispose());
  const { metafile } = await bundle.rebuild();
  const { outputs } = metafile;
  const inputsOf = (name) => {
    const [file] = Object.entries(outputs).find(([, { inputs }]) =>
      Object.keys(inputs).some((input) => input.includes(`/${name}.ts`)),
    );
    const found = new Set([file]);
    for (const next of found) {
      for (const { path: target, kind } of outputs[next].imports) {
        if (kind === "import-statement") found.add(target);
      }
    }
    return [...found].flatMap((next) => Object.keys(outputs[next].inputs)).join();
  };
  assert.match(inputsOf("first"), /protocol-request\.ts/u);
  assert.doesNotMatch(inputsOf("first"), /session-projection/u);
  assert.match(inputsOf("second"), /session-projection\.ts/u);
});

test("an index file may name types beside its values", async (t) => {
  const index = path.join(repoRoot, "packages/gateway-protocol/src/schema/agents-models-skills.ts");
  assert.match(await fs.readFile(index, "utf8"), /^ {2}type AgentsCreateParams,$/mu);
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "repo-sources-"));
  t.after(() => fs.rm(folder, { recursive: true }));
  const entry = path.join(folder, "index.ts");
  await fs.writeFile(
    entry,
    `import { AgentsCreateParamsSchema as schema } from "@openclaw/gateway-protocol/schema/agents-models-skills";
    console.log(schema);`,
  );
  const bundle = await bundleContext(entry);
  t.after(() => bundle.dispose());
  const { errors, metafile } = await bundle.rebuild();
  assert.deepEqual(errors, []);
  assert.ok(Object.keys(metafile.inputs).some((file) => file.includes("schema/agents-create.ts")));
});

test("a syntax error in a repo file names the file", async (t) => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "repo-sources-"));
  t.after(() => fs.rm(folder, { recursive: true }));
  const entry = path.join(folder, "broken.ts");
  await fs.writeFile(entry, "export const = 1;\n");
  const bundle = await bundleContext(entry);
  t.after(() => bundle.dispose());
  await assert.rejects(bundle.rebuild(), (error) => {
    assert.equal(error.errors.length, 1);
    assert.match(error.errors[0].location.file, /broken\.ts/u);
    return true;
  });
});
