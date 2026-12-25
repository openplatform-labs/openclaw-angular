import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** Angular builds with it already. */
async function loadRolldown() {
  const angular = createRequire(import.meta.url).resolve("@angular/build/package.json");
  return import(createRequire(angular).resolve("rolldown"));
}

const isMain = (file) => /^main-[^/]+\.js$/u.test(file);

/** The modules of the source that `file` holds and that something loads by name. */
export const entryPointsOf = ({ entryPoint, entryPoints }) =>
  entryPoints ?? (entryPoint ? [entryPoint] : []);

/** `file` and all that it imports before it runs. */
export function staticFiles(outputs, file, found = new Set()) {
  if (found.has(file) || !outputs[file]) return found;
  found.add(file);
  for (const { path: next, kind } of outputs[file].imports) {
    if (kind === "import-statement") staticFiles(outputs, next, found);
  }
  return found;
}

/** What `sources` need before they run. A source that nothing loads by name any more is an error. */
export function filesOf(outputs, sources) {
  const files = new Set();
  for (const source of sources) {
    const entries = Object.keys(outputs).filter((file) =>
      entryPointsOf(outputs[file]).some((entry) => entry.endsWith(source)),
    );
    if (entries.length === 0)
      throw new Error(`${source} of BOOT_ENTRIES is not loaded on demand any more.`);
    for (const entry of entries) staticFiles(outputs, entry, files);
  }
  return files;
}

/** Every file that the app loads on demand somewhere, but for what only `beyond` asks for. */
function findLoads(outputs, main, beyond) {
  const found = new Set([main]);
  for (const load of found) {
    if (beyond.has(load)) continue;
    for (const file of staticFiles(outputs, load)) {
      for (const { path: next, kind } of outputs[file].imports) {
        if (kind === "dynamic-import" && outputs[next]) found.add(next);
      }
    }
  }
  found.delete(main);
  return [...found];
}

/**
 * What one more request costs, in bytes of script. A browser waits for six files at a time, and in a
 * sixth of a round trip of 40 ms, 20 Mbit/s bring 17 kB, which are 50 kB before compression.
 */
const REQUEST = 50_000;
/** A page opens the app often; the other parts load one by one, mostly after their page. */
const weigh = (file, boot, { entryPoint = "" }) =>
  boot.has(file) ? 3 : /\.page\.ts$/u.test(entryPoint) ? 1 : 0.3;

/**
 * Joins files that are mostly loaded together, as long as the saved requests weigh more than the
 * code that some loads then get without need. No two groups import each other, so everything still
 * runs after what it imports.
 */
function joinByLoads(outputs, files, loads) {
  const groups = files.map((file) => ({
    files: [file],
    bytes: outputs[file].bytes,
    loads: new Set(),
    next: new Set(),
  }));
  const groupOf = new Map(files.map((file, index) => [file, groups[index]]));
  for (const { file, weight } of loads) {
    const load = { weight };
    for (const needed of staticFiles(outputs, file)) groupOf.get(needed)?.loads.add(load);
  }
  for (const group of groups) {
    for (const { path: next, kind } of outputs[group.files[0]].imports) {
      const target = kind === "import-statement" && groupOf.get(next);
      if (target && target !== group) group.next.add(target);
    }
  }
  const sum = (set) => [...set].reduce((total, { weight }) => total + weight, 0);
  const gain = (a, b) => {
    const both = sum(a.loads.intersection(b.loads));
    return REQUEST * both - b.bytes * (sum(a.loads) - both) - a.bytes * (sum(b.loads) - both);
  };
  /** Another group between the two would have to run after one and before the other. */
  const isBetween = (from, to) => {
    const seen = new Set([...from.next].filter((group) => group !== to));
    for (const group of seen) {
      if (group === to) return true;
      for (const next of group.next) seen.add(next);
    }
    return false;
  };

  let pairs = groups.flatMap((a, index) =>
    groups.slice(index + 1).map((b) => ({ a, b, gain: gain(a, b) })),
  );
  const left = new Set(groups);
  for (;;) {
    pairs = pairs.filter((pair) => pair.gain > 0);
    const best = pairs.reduce((a, b) => (a && a.gain >= b.gain ? a : b), undefined);
    if (!best) return [...left].map((group) => group.files);
    const { a, b } = best;
    if (isBetween(a, b) || isBetween(b, a)) {
      best.gain = 0;
      continue;
    }
    a.files.push(...b.files);
    a.bytes += b.bytes;
    a.loads = a.loads.union(b.loads);
    a.next = a.next.union(b.next);
    a.next.delete(a);
    a.next.delete(b);
    left.delete(b);
    for (const group of left) {
      if (group.next.delete(b) && group !== a) group.next.add(a);
    }
    pairs = pairs.filter((pair) => pair.a !== b && pair.b !== b);
    for (const pair of pairs) if (pair.a === a || pair.b === a) pair.gain = gain(pair.a, pair.b);
  }
}

/**
 * The name of the group of each file that the start needs. The app and the shell are one file each:
 * nothing works without the first, and every page without a document of its own needs the second.
 */
export function planGroups(outputs, { app, chat, new: newSession }) {
  const main = Object.keys(outputs).find(isMain);
  if (!main) throw new Error("The build has no main script.");
  const names = new Map([...staticFiles(outputs, main)].map((file) => [file, "main"]));
  const assign = (name, files) => {
    for (const file of files) if (!names.has(file)) names.set(file, name);
  };
  assign("app", filesOf(outputs, app));
  const shell = chat.filter((source) => newSession.includes(source));
  assign("shell", filesOf(outputs, shell));

  const pageOf = (sources) => sources.filter((source) => !shell.includes(source));
  const pages = [...pageOf(chat), ...pageOf(newSession)];
  const boot = new Set(
    Object.keys(outputs).filter((file) =>
      entryPointsOf(outputs[file]).some((entry) => pages.some((page) => entry.endsWith(page))),
    ),
  );
  const loads = findLoads(outputs, main, boot).map((file) => ({
    file,
    weight: weigh(file, boot, outputs[file]),
  }));
  const files = [...filesOf(outputs, pages)].filter((file) => !names.has(file));
  joinByLoads(outputs, files, loads).forEach((group, index) => assign(`part${index + 1}`, group));
  return names;
}

const inputsOf = (outputs, ids) => {
  const inputs = {};
  for (const id of ids) {
    for (const [input, { bytesInOutput }] of Object.entries(outputs[id].inputs ?? {})) {
      inputs[input] = { bytesInOutput: (inputs[input]?.bytesInOutput ?? 0) + bytesInOutput };
    }
  }
  return inputs;
};

/**
 * esbuild makes one file of what the same pages share, which leaves hundreds of small files for a
 * page to wait for. This puts them together, as ui/config/control-ui-chunking.ts does for ui/src.
 * Returns the outputs as they are then, and the new name of the main script, whose content changed.
 */
export async function joinChunks({ directory, outputs, entries }) {
  const names = planGroups(outputs, entries);
  const main = Object.keys(outputs).find(isMain);
  const read = new Set();
  const { rolldown } = await loadRolldown();
  const bundle = await rolldown({
    input: main,
    logLevel: "silent",
    preserveEntrySignatures: "allow-extension",
    plugins: [
      {
        name: "built-chunks",
        resolveId(source) {
          const file = source.replace(/^\.\//u, "");
          return outputs[file] && file.endsWith(".js") ? file : { id: source, external: true };
        },
        load(file) {
          read.add(file);
          return { code: fs.readFileSync(path.join(directory, file), "utf8") };
        },
      },
    ],
  });
  const withoutHash = ({ name }) =>
    `${outputs[`${name}.js`] ? name.replace(/-[\w-]{8}$/u, "") : name}-[hash].js`;
  const { output } = await bundle
    .generate({
      minify: { mangle: false, compress: false },
      entryFileNames: withoutHash,
      chunkFileNames: withoutHash,
      codeSplitting: {
        includeDependenciesRecursively: false,
        groups: [{ name: (file) => names.get(file) ?? null }],
      },
    })
    .finally(() => bundle.close());

  for (const file of read) fs.rmSync(path.join(directory, file));
  const joined = Object.fromEntries(Object.entries(outputs).filter(([file]) => !read.has(file)));
  for (const chunk of output) {
    fs.writeFileSync(path.join(directory, chunk.fileName), chunk.code);
    // The bundler may add modules of its own.
    const ids = chunk.moduleIds.filter((id) => outputs[id]);
    const loaded = new Set([...ids, chunk.facadeModuleId].filter((id) => outputs[id]));
    joined[chunk.fileName] = {
      bytes: Buffer.byteLength(chunk.code),
      entryPoints: [...loaded].flatMap((id) => entryPointsOf(outputs[id])),
      imports: [
        ...chunk.imports.map((file) => ({ path: file, kind: "import-statement" })),
        ...chunk.dynamicImports.map((file) => ({ path: file, kind: "dynamic-import" })),
      ],
      exports: chunk.exports,
      inputs: inputsOf(outputs, ids),
    };
  }
  return { outputs: joined, main, renamedMain: output.find((chunk) => chunk.isEntry).fileName };
}
