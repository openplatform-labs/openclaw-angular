import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { filesOf, joinChunks, planGroups, staticFiles } from "./chunk-groups.mjs";

const ENTRIES = {
  app: ["src/main.runtime.ts"],
  chat: ["shell.ts", "chat.page.ts"],
  new: ["shell.ts", "new.page.ts"],
};
const SMALL = 1_000;
const LARGE = 200_000;

const statics = (...files) => files.map((file) => ({ path: file, kind: "import-statement" }));
const dynamics = (...files) => files.map((file) => ({ path: file, kind: "dynamic-import" }));
const out = (imports, { bytes = SMALL, entryPoint } = {}) => ({ imports, bytes, entryPoint });

/** The start, a shell with two pages, and a third page that shares `chunk-MARKDOWN.js` with chat. */
const outputs = (extra = {}) => ({
  "main-AAAAAAAA.js": out([...statics("chunk-SOCKET00.js"), ...dynamics("runtime-AAAAAAAA.js")]),
  "chunk-SOCKET00.js": out([]),
  "runtime-AAAAAAAA.js": out(
    [
      ...statics("chunk-SOCKET00.js", "chunk-ANGULAR0.js"),
      ...dynamics("shell-AAAAAAAA.js", "chat-AAAAAAAA.js", "new-AAAAAAAA.js", "about-AAAAAAAA.js"),
    ],
    { entryPoint: "src/main.runtime.ts" },
  ),
  "chunk-ANGULAR0.js": out([]),
  "shell-AAAAAAAA.js": out(statics("chunk-ANGULAR0.js", "chunk-MENU0000.js"), {
    entryPoint: "src/app/shell.ts",
  }),
  "chunk-MENU0000.js": out([]),
  "chat-AAAAAAAA.js": out(
    [
      ...statics(
        "chunk-MENU0000.js",
        "chunk-MARKDOWN.js",
        "chunk-COMPOSER.js",
        "chunk-EDITOR00.js",
      ),
      ...dynamics("details-AAAAAAAA.js"),
    ],
    { entryPoint: "src/app/chat.page.ts" },
  ),
  "new-AAAAAAAA.js": out(statics("chunk-COMPOSER.js", "chunk-EDITOR00.js"), {
    entryPoint: "src/app/new.page.ts",
  }),
  "about-AAAAAAAA.js": out(statics("chunk-MARKDOWN.js"), { entryPoint: "src/app/about.page.ts" }),
  "details-AAAAAAAA.js": out(statics("chunk-COMPOSER.js"), { entryPoint: "src/app/details.ts" }),
  "chunk-MARKDOWN.js": out([], { bytes: LARGE }),
  "chunk-COMPOSER.js": out(statics("chunk-EDITOR00.js"), { bytes: LARGE }),
  "chunk-EDITOR00.js": out([], { bytes: LARGE }),
  "styles-AAAAAAAA.css": out([]),
  ...extra,
});

const members = (names, name) =>
  [...names].filter(([, group]) => group === name).map(([file]) => file.split("-")[0] + file[6]);

test("the entry, the app and the shell are one file each", () => {
  const names = planGroups(outputs(), ENTRIES);
  const groupOf = (file) => names.get(file);
  assert.equal(groupOf("main-AAAAAAAA.js"), "main");
  assert.equal(groupOf("chunk-SOCKET00.js"), "main");
  assert.equal(groupOf("runtime-AAAAAAAA.js"), "app");
  assert.equal(groupOf("chunk-ANGULAR0.js"), "app");
  assert.equal(groupOf("shell-AAAAAAAA.js"), "shell");
  assert.equal(groupOf("chunk-MENU0000.js"), "shell");
  assert.equal(members(names, "main").length, 2);
});

test("files with the same pages are joined, and no page gets much that it does not need", () => {
  const names = planGroups(outputs(), ENTRIES);
  const groupOf = (file) => names.get(file);
  assert.equal(groupOf("chunk-COMPOSER.js"), groupOf("chunk-EDITOR00.js"));
  assert.notEqual(groupOf("chunk-MARKDOWN.js"), groupOf("chunk-COMPOSER.js"));
  assert.notEqual(groupOf("chat-AAAAAAAA.js"), "shell");
  // The router loads it, but not at the start.
  assert.equal(groupOf("about-AAAAAAAA.js"), undefined);
  assert.equal(groupOf("details-AAAAAAAA.js"), undefined);
});

test("a small file joins others, although one page does not need it", () => {
  const { "chunk-MARKDOWN.js": markdown, ...rest } = outputs();
  const names = planGroups(
    { ...rest, "chunk-MARKDOWN.js": { ...markdown, bytes: SMALL } },
    ENTRIES,
  );
  assert.equal(names.get("chunk-MARKDOWN.js"), names.get("chat-AAAAAAAA.js"));
});

test("no two groups need each other", () => {
  // Both ends belong to the same page, and the large middle to every page.
  const base = outputs({
    "chunk-TOP00000.js": out(statics("chunk-MIDDLE00.js")),
    "chunk-MIDDLE00.js": out(statics("chunk-BOTTOM00.js"), { bytes: LARGE }),
    "chunk-BOTTOM00.js": out([], { bytes: LARGE }),
  });
  base["chat-AAAAAAAA.js"].imports.push(...statics("chunk-TOP00000.js", "chunk-BOTTOM00.js"));
  base["about-AAAAAAAA.js"].imports.push(...statics("chunk-MIDDLE00.js"));
  const names = planGroups(base, ENTRIES);
  const groups = [...new Set(names.values())];
  const needs = new Map(groups.map((name) => [name, new Set()]));
  for (const [file, name] of names) {
    for (const { path: next, kind } of base[file].imports) {
      const target = names.get(next);
      if (kind === "import-statement" && target !== name) needs.get(name).add(target);
    }
  }
  for (const name of groups) {
    const found = new Set(needs.get(name));
    for (const next of found) for (const further of needs.get(next)) found.add(further);
    assert.ok(!found.has(name), `${name} needs itself`);
  }
});

const SOURCES = {
  "main-AAAAAAAA.js": `import{ran}from"./chunk-SOCKET00.js";ran("main");
    export const app=()=>import("./runtime-AAAAAAAA.js");`,
  "chunk-SOCKET00.js": `export const order=[];export const ran=name=>order.push(name);ran("socket");`,
  "runtime-AAAAAAAA.js": `import{order}from"./chunk-SOCKET00.js";import{base}from"./chunk-ANGULAR0.js";
    export{order,base};export const pages={
      shell:()=>import("./shell-AAAAAAAA.js"),chat:()=>import("./chat-AAAAAAAA.js"),
      new:()=>import("./new-AAAAAAAA.js"),about:()=>import("./about-AAAAAAAA.js")};`,
  "chunk-ANGULAR0.js": `export class base{}`,
  "shell-AAAAAAAA.js": `import{base}from"./chunk-ANGULAR0.js";import{menu}from"./chunk-MENU0000.js";
    export class Shell extends base{name=menu}`,
  "chunk-MENU0000.js": `export const menu="menu";`,
  "chat-AAAAAAAA.js": `import{menu}from"./chunk-MENU0000.js";import{markdown}from"./chunk-MARKDOWN.js";
    import{Composer}from"./chunk-COMPOSER.js";import{Editor}from"./chunk-EDITOR00.js";
    export const Chat=[menu,markdown,new Composer() instanceof Editor].join();
    export const details=()=>import("./details-AAAAAAAA.js");`,
  "new-AAAAAAAA.js": `import{Composer}from"./chunk-COMPOSER.js";import"./chunk-EDITOR00.js";
    export const New=Composer.name;`,
  "about-AAAAAAAA.js": `import{markdown}from"./chunk-MARKDOWN.js";export const About=markdown;`,
  "details-AAAAAAAA.js": `import{Composer}from"./chunk-COMPOSER.js";export const Details=new Composer().url;`,
  "chunk-MARKDOWN.js": `export const markdown="markdown";`,
  "chunk-COMPOSER.js": `import{Editor}from"./chunk-EDITOR00.js";
    export class Composer extends Editor{url=new URL("./worker-WWWWWWWW.js",import.meta.url).pathname}`,
  "chunk-EDITOR00.js": `export class Editor{}`,
  "styles-AAAAAAAA.css": "a{}",
};

async function join(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "chunk-groups-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(path.join(directory, "package.json"), '{"type":"module"}');
  for (const [file, text] of Object.entries(SOURCES)) {
    fs.writeFileSync(path.join(directory, file), text);
  }
  const worker = { "worker-WWWWWWWW.js": out([], { entryPoint: "src/some.worker.ts" }) };
  fs.writeFileSync(path.join(directory, "worker-WWWWWWWW.js"), "postMessage(1)");
  const result = await joinChunks({ directory, outputs: outputs(worker), entries: ENTRIES });
  return { ...result, directory };
}

test("the joined files do the same as before", async (t) => {
  const { directory, main, renamedMain } = await join(t);
  assert.equal(main, "main-AAAAAAAA.js");
  const entry = await import(pathToFileURL(path.join(directory, renamedMain)).href);
  const { order, base, pages } = await entry.app();
  assert.deepEqual(order, ["socket", "main"]);
  const { Shell } = await pages.shell();
  assert.ok(new Shell() instanceof base);
  const { Chat, details } = await pages.chat();
  assert.equal(Chat, "menu,markdown,true");
  assert.equal((await pages.new()).New, "Composer");
  assert.equal((await pages.about()).About, "markdown");
  // A worker stands beside the file that starts it.
  const { Details } = await details();
  assert.equal(
    fs.realpathSync(Details),
    fs.realpathSync(path.join(directory, "worker-WWWWWWWW.js")),
  );
});

test("every file is named after its content and described as before", async (t) => {
  const { directory, outputs: joined, renamedMain } = await join(t);
  const scripts = fs.readdirSync(directory).filter((file) => file.endsWith(".js"));
  assert.deepEqual(
    Object.keys(joined)
      .filter((file) => file.endsWith(".js"))
      .toSorted(),
    scripts.toSorted(),
  );
  for (const file of scripts) assert.match(file, /-[\w-]{8}\.js$/u);
  assert.match(renamedMain, /^main-/u);
  assert.notEqual(renamedMain, "main-AAAAAAAA.js");
  assert.ok(joined["styles-AAAAAAAA.css"]);
  assert.deepEqual([...staticFiles(joined, renamedMain)], [renamedMain]);
  const namesOf = (sources) =>
    [...filesOf(joined, sources)].map((file) => file.replace(/-[\w-]{8}\.js$/u, "")).toSorted();
  // The bundler keeps a helper of its own apart.
  assert.deepEqual(namesOf(ENTRIES.app), ["app", "main", "rolldown-runtime"]);
  const chat = namesOf(ENTRIES.chat).filter((file) => !/^part\d+$/u.test(file));
  assert.deepEqual(chat, ["app", "main", "rolldown-runtime", "shell"]);
  for (const [file, { bytes }] of Object.entries(joined)) {
    if (/^(?:main|app|shell|part)/u.test(file)) {
      assert.equal(bytes, fs.statSync(path.join(directory, file)).size);
    }
  }
});

test("a source of the start that nothing loads fails the build", () => {
  assert.throws(
    () => planGroups(outputs(), { ...ENTRIES, app: ["src/gone.ts"] }),
    /src\/gone\.ts of BOOT_ENTRIES is not loaded on demand any more/u,
  );
});
