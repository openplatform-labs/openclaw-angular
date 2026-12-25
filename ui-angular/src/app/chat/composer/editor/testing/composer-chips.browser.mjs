// The chips in Chromium, with real typing, input methods, clipboard, mouse and undo:
//   node src/gallery/screenshots.mjs composer-chips <output folder> --site <site folder>
//   node src/app/chat/composer/editor/testing/composer-chips.browser.mjs <site folder> [words]
// It has the checks of ui/src/pages/chat/composer-editor*.browser.test.ts,
// composer-native-drop.browser.test.ts and new-session/composer-editor.browser.test.ts.
// With words, only the checks that have one of them in their name run.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchChromium } from "../../../../../../mock/chromium.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../..");
const [siteFolder, ...words] = process.argv.slice(2);
if (!siteFolder) {
  console.error("Usage: composer-chips.browser.mjs <site folder> [words]");
  process.exit(2);
}
const pages = path.join(path.resolve(siteFolder), "build/browser");
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const MENTIONS = "application/x-openclaw-mentions";
const KINDS = ["chat", "new-session"];

const mention = (profileId, start = 0, end = 5) => ({ profileId, start, end });
const ALEX = { text: "Ask @Alex after", mentions: [mention("alex-one", 4, 9)] };

const checks = {};
const check = (name, run) => (checks[name] = run);
const eachKind = (name, run) =>
  KINDS.forEach((kind) => check(`${kind}: ${name}`, (t) => run(t, kind)));

async function until(what, read, expected = true, limit = 5000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    try {
      assert.deepEqual(value, expected);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  } while (Date.now() < end);
  assert.deepEqual(value, expected, what);
}

/** The helpers of one check. `open` puts another composer into the page. */
function createTools(page, context) {
  let count = 0;
  const { keyboard } = page;
  const frames = () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  const open = async (options = {}, { mounted = Boolean(options.mentions?.length) } = {}) => {
    const index = count++;
    await page.evaluate((next) => composerChips.open(next), options);
    const root = page.locator(`#stage-${index}`);
    const textarea = root.locator("textarea");
    await textarea.waitFor({ state: "attached" });
    if (options.kind === "new-session") {
      await page.evaluate(
        ([at, text, mentions]) => composerChips.restore(at, text, mentions),
        [index, options.text ?? "", options.mentions ?? []],
      );
    }
    const call = (name, ...args) =>
      page.evaluate(([key, at, rest]) => composerChips[key](at, ...rest), [name, index, args]);
    const f = {
      index,
      root,
      textarea,
      content: root.locator(".cm-content"),
      call,
      isMounted: () => root.locator(".cm-editor").count().then(Boolean),
      mounted: () => root.locator(".cm-editor").waitFor(),
      value: () => call("value"),
      expect: async (draft, mentions) => {
        const expected = { draft, mentions: mentions ?? [], text: draft };
        await until(
          "the draft",
          async () => ({ ...(await call("value")), text: await textarea.inputValue() }),
          expected,
        );
      },
      select: async (start, end) => {
        await call("focus");
        await call("select", start, end ?? start);
      },
      selection: () => textarea.evaluate((field) => [field.selectionStart, field.selectionEnd]),
      restore: (draft, mentions) => call("restore", draft, mentions),
      people: () => root.locator(".chat-composer-mention").allTextContents(),
      skills: () => root.locator(".chat-composer-skill").allTextContents(),
      sessions: () => root.locator(".markdown-session-link").allTextContents(),
      /**
       * Runs `action(view, argument, state)`, with the module @codemirror/state. As one expression,
       * because the policy of the page forbids eval.
       */
      view: (action, argument = null) =>
        page.evaluate(`(async () => (${action})(
          await composerChips.view(${index}),
          ${JSON.stringify(argument)},
          await composerChips.state(),
        ))()`),
      /** Sends a clipboard event and gives what the clipboard has then. */
      clipboard: (type, data = {}, target = "visible") =>
        page.evaluate(
          ([at, kind, entries, where]) => {
            const field = composerChips.textarea(at);
            const element =
              where === "native" ? field : (composerChips.editor(at)?.focusElement ?? field);
            const clipboardData = new DataTransfer();
            Object.entries(entries).forEach(([format, value]) =>
              clipboardData.setData(format, value),
            );
            element.dispatchEvent(
              new ClipboardEvent(kind, { bubbles: true, cancelable: true, clipboardData }),
            );
            return Object.fromEntries(
              [...clipboardData.types].map((format) => [format, clipboardData.getData(format)]),
            );
          },
          [index, type, data, target],
        ),
    };
    if (mounted) await f.mounted();
    return f;
  };
  const clear = async () => {
    await page.evaluate(() => composerChips.close());
    await page.locator("#stage-0").waitFor({ state: "detached" });
    count = 0;
  };
  const undo = () => keyboard.press(`${MOD}+z`);
  const redo = () => keyboard.press(`${MOD}+Shift+z`);
  const press = async (...keys) => {
    for (const key of keys) await keyboard.press(key);
  };
  return {
    page,
    context,
    open,
    clear,
    undo,
    redo,
    press,
    frames,
    type: (text) => keyboard.type(text),
  };
}

const personTransfer = (label, people) => ({
  "text/plain": label,
  [MENTIONS]: JSON.stringify(people),
});
const BOB = personTransfer("@Bob", [mention("bob", 0, 4)]);
const ALEX_COPY = personTransfer("@Alex", [mention("alex-one")]);
const FIRST = { text: "@Alex ", mentions: [mention("alex-one")] };

// ---------------------------------------------------------------- composer-editor.browser.test.ts

eachKind("a possessive is attached without losing the chip or undo", async (t, kind) => {
  for (const quote of ["'", "’"]) {
    await t.clear();
    const f = await t.open({ kind, ...FIRST });
    await f.select(6);
    await t.type(quote);
    await f.expect(`@Alex${quote}`, FIRST.mentions);
    await t.undo();
    await f.expect("@Alex ", FIRST.mentions);
    await t.redo();
    await f.expect(`@Alex${quote}`, FIRST.mentions);
    await t.type("s");
    await f.expect(`@Alex${quote}s`, FIRST.mentions);
    await f.select(0);
    await t.type(quote);
    await f.expect(`${quote}@Alex${quote}s`, [mention("alex-one", 1, 6)]);
  }
});

eachKind("an emoji completion is taken back with and without Caps Lock", async (t, kind) => {
  for (const capsLock of [false, true]) {
    await t.clear();
    const f = await t.open({ kind, ...FIRST });
    await f.select(6);
    await t.type("arrives :smi");
    await t.page.evaluate(() => composerChips.editor(0).replace("😄", 14, 18));
    await f.expect("@Alex arrives 😄", FIRST.mentions);
    const historyKey = (shiftKey) =>
      f.content.evaluate(
        (content, [caps, shift, apple]) =>
          content.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: caps !== shift ? "Z" : "z",
              code: "KeyZ",
              keyCode: 90,
              ctrlKey: !apple,
              metaKey: apple,
              shiftKey: shift,
              modifierCapsLock: caps,
              bubbles: true,
              cancelable: true,
            }),
          ),
        [capsLock, shiftKey, MOD === "Meta"],
      );
    await historyKey(false);
    await f.expect("@Alex arrives :smi", FIRST.mentions);
    await historyKey(true);
    await f.expect("@Alex arrives 😄", FIRST.mentions);
    await historyKey(true);
    await f.expect("@Alex arrives 😄", FIRST.mentions);
  }
});

check(
  "chat: the draft that comes back does not rebuild the chips, a new picture does",
  async (t) => {
    const f = await t.open({ ...ALEX });
    await f.select(0);
    await f.view((view, _given, { StateEffect }) => {
      window.reconciliations = 0;
      view.dispatch({
        effects: StateEffect.appendConfig.of(
          view.constructor.updateListener.of((update) => {
            window.reconciliations += update.transactions.filter(
              (transaction) => !transaction.docChanged && transaction.isUserEvent("input.complete"),
            ).length;
          }),
        ),
      });
      view.dom.querySelector(".chat-composer-mention").same = true;
    });
    await t.type("Hello ");
    await f.expect("Hello Ask @Alex after", [mention("alex-one", 10, 15)]);
    await t.frames();
    assert.equal(await t.page.evaluate(() => window.reconciliations), 0);
    assert.equal(
      await f.root.locator(".chat-composer-mention").evaluate((chip) => chip.same === true),
      true,
    );
  },
);

eachKind("the editor fits a very low conversation", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.root.evaluate((stage) => {
    const pane = document.createElement("div");
    pane.id = "low-pane";
    pane.style.cssText = "container: chat-conversation / size; width: 230px; height: 150px";
    stage.before(pane);
    pane.append(stage);
  });
  await t.frames();
  const style = await f.root.locator(".cm-editor").evaluate((editor) => ({
    padding: getComputedStyle(editor).paddingBlock,
    more:
      editor.getBoundingClientRect().height -
      Number.parseFloat(getComputedStyle(editor).lineHeight),
  }));
  await f.root.evaluate((stage) => {
    const pane = document.querySelector("#low-pane");
    pane.after(stage);
    pane.remove();
  });
  assert.deepEqual(style, { padding: "2px", more: 4 });
});

eachKind(
  "typing goes to the caret when WebKit names the other side of a space",
  async (t, kind) => {
    const f = await t.open({ kind, ...FIRST });
    await f.select(6);
    const prevented = await f.view((view) => {
      const { node, offset } = view.domAtPos(5);
      const range = {
        startContainer: node,
        startOffset: offset,
        endContainer: node,
        endOffset: offset,
      };
      const event = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertText",
        data: "a",
        targetRanges: [new StaticRange(range)],
      });
      view.contentDOM.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(prevented, true);
    await f.expect("@Alex a", FIRST.mentions);
    assert.deepEqual(await f.selection(), [7, 7]);
  },
);

eachKind("the spaces beside a chip stay when they are deleted", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(9);
  await t.press("Delete");
  await f.expect(ALEX.text, ALEX.mentions);
  await f.select(4);
  await t.press("Backspace");
  await f.expect(ALEX.text, ALEX.mentions);
  assert.deepEqual(await f.selection(), [3, 3]);
  await f.select(10);
  await t.press("Backspace");
  assert.deepEqual(await f.selection(), [9, 9]);
  await t.press("Backspace");
  await f.expect("Ask  after");
});

const composition = (view, [text, ended = text]) => {
  const at = view.state.selection.main;
  const fire = (type, init) =>
    view.contentDOM.dispatchEvent(new CompositionEvent(type, { bubbles: true, ...init }));
  fire("compositionstart");
  if (text) {
    view.dispatch({ ...view.state.replaceSelection(text), userEvent: "input.type.compose" });
  }
  if (ended !== null) fire("compositionend", { data: ended });
  return [at.from, at.to];
};

eachKind("undo takes a composition back apart from earlier edits", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(0);
  await t.type("Hello ");
  await f.select(15);
  await f.view(composition, ["你"]);
  await f.expect("Hello Ask @Alex 你 after", [mention("alex-one", 10, 15)]);
  await t.undo();
  await f.expect("Hello Ask @Alex after", [mention("alex-one", 10, 15)]);
});

eachKind("a cancelled composition leaves nothing for undo", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(0);
  await f.view((view) =>
    view.dispatch({ changes: { from: 0, insert: "Hello " }, userEvent: "input.type" }),
  );
  await f.select(15);
  await f.view(composition, [""]);
  await f.expect("Hello Ask @Alex after", [mention("alex-one", 10, 15)]);
  await t.undo();
  await f.expect(ALEX.text, ALEX.mentions);
});

for (const [start, end, draft, at] of [
  [0, 4, "你 @Alex after", 2],
  [9, 10, "Ask @Alex 你after", 4],
]) {
  eachKind(
    `an input method replaces the selection ${start} to ${end} beside a chip`,
    async (t, kind) => {
      const f = await t.open({ kind, ...ALEX });
      await f.select(start, end);
      await f.view(composition, ["你"]);
      await f.expect(draft, [mention("alex-one", at, at + 5)]);
    },
  );
}

for (const [at, draft, start] of [
  [4, "Ask 你 @Alex after", 6],
  [9, "Ask @Alex 你 after", 4],
]) {
  eachKind(`the person stays while an input method writes at ${at}`, async (t, kind) => {
    const f = await t.open({ kind, ...ALEX });
    await f.select(at);
    // As two tasks, because a browser runs the microtasks between the event and the text.
    await f.view((view) =>
      view.contentDOM.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })),
    );
    await f.view((view) =>
      view.dispatch({ ...view.state.replaceSelection("你"), userEvent: "input.type.compose" }),
    );
    await t.frames();
    const { value, chips } = await f.view((view) => ({
      value: view.state.doc.toString(),
      chips: view.dom.querySelectorAll(".chat-composer-mention").length,
    }));
    assert.deepEqual([value, chips], [draft, 1]);
    await f.view((view) =>
      view.contentDOM.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })),
    );
    await f.expect(draft, [mention("alex-one", start, start + 5)]);
  });
}

check("chat: an input method of the system writes beside a chip", async (t) => {
  const f = await t.open({ ...ALEX });
  const cdp = await t.context.newCDPSession(t.page);
  await f.select(ALEX.text.length);
  await cdp.send("Input.imeSetComposition", { text: "に", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "にほん", selectionStart: 3, selectionEnd: 3 });
  assert.equal(await f.textarea.getAttribute("data-composing"), "");
  assert.equal((await f.value()).draft, ALEX.text);
  await cdp.send("Input.insertText", { text: "日本" });
  await f.expect(`${ALEX.text}日本`, ALEX.mentions);
  assert.equal(await f.textarea.getAttribute("data-composing"), null);
  await f.select(9);
  await cdp.send("Input.imeSetComposition", { text: "さん", selectionStart: 2, selectionEnd: 2 });
  await cdp.send("Input.insertText", { text: "さん" });
  await f.expect("Ask @Alex さん after日本", ALEX.mentions);
  assert.deepEqual(await f.people(), ["@Alex"]);
});

eachKind("cutting one of two people with the same name keeps the other", async (t, kind) => {
  const both = [mention("alex-one"), mention("alex-two", 6, 11)];
  const f = await t.open({ kind, text: "@Alex @Alex", mentions: both });
  await f.select(0, 6);
  await f.clipboard("cut");
  await f.expect("@Alex", [mention("alex-two")]);
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await t.undo();
    await f.expect("@Alex @Alex", both);
    await t.redo();
    await f.expect("@Alex", [mention("alex-two")]);
  }
});

eachKind("a person that is pasted into a word gets spaces", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(12);
  await f.clipboard("paste", BOB);
  await f.expect("Ask @Alex af @Bob ter", [...ALEX.mentions, mention("bob", 13, 17)]);
});

eachKind("a copied person stays the same one beside another chip", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(4, 9);
  const copied = await f.clipboard("copy");
  await f.select(4);
  await f.clipboard("paste", copied);
  await f.expect("Ask @Alex @Alex after", [...ALEX.mentions, mention("alex-one", 10, 15)]);
});

eachKind("a person is one chip with a picture that wraps with the text", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await t.frames();
  const chip = f.root.locator(".chat-composer-mention");
  assert.equal(await chip.count(), 1);
  assert.equal(await f.root.getByRole("textbox").count(), 1);
  const look = await f.view((view) => {
    const element = view.dom.querySelector(".chat-composer-mention");
    const box = element.getBoundingClientRect();
    const avatar = element.querySelector(".markdown-person-reference__avatar");
    const walker = document.createTreeWalker(view.contentDOM, NodeFilter.SHOW_TEXT);
    const names = [];
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.includes("Alex")) names.push(walker.currentNode);
    }
    const range = document.createRange();
    range.selectNodeContents(names[0]);
    const field = view.dom.previousElementSibling;
    return {
      reference: element.classList.contains("markdown-person-reference"),
      editable: element.getAttribute("contenteditable"),
      avatar:
        avatar.getBoundingClientRect().width >=
        Number.parseFloat(getComputedStyle(element).fontSize),
      gap: range.getBoundingClientRect().left - avatar.getBoundingClientRect().right >= 2,
      names: names.length,
      before: Math.abs(view.coordsAtPos(4).right - box.left) < 1,
      after: Math.abs(view.coordsAtPos(9, -1).left - box.right) < 1,
      native: [field.localName, field.hidden, field.getBoundingClientRect().width],
      text: view.state.doc.toString(),
    };
  });
  assert.deepEqual(look, {
    reference: true,
    editable: "false",
    avatar: true,
    gap: true,
    names: 1,
    before: true,
    after: true,
    native: ["textarea", true, 0],
    text: ALEX.text,
  });
  await f.root.evaluate((stage) => (stage.style.width = "110px"));
  await t.frames();
  const wrapped = await f.view((view) => {
    const end = view.coordsAtPos(view.state.doc.length);
    return [
      end.bottom > view.coordsAtPos(0).bottom,
      end.right <= view.contentDOM.getBoundingClientRect().right + 1,
    ];
  });
  assert.deepEqual(wrapped, [true, true]);
});

eachKind("there is one caret, as high as the text, on each side of a chip", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  const line = await f.view((view) => Number.parseFloat(getComputedStyle(view.dom).lineHeight));
  const heights = [];
  for (const position of [3, 4, 9, 10]) {
    await f.select(position);
    await t.frames();
    const carets = f.root.locator(".cm-cursor-primary");
    assert.equal(await carets.count(), 1);
    heights.push(await carets.evaluate((caret) => caret.getBoundingClientRect().height));
    assert.equal(
      await f.content.evaluate((content) => getComputedStyle(content).caretColor),
      "rgba(0, 0, 0, 0)",
    );
  }
  assert.ok(Math.min(...heights) > 0 && Math.max(...heights) <= line, String(heights));
  assert.ok(Math.max(...heights) - Math.min(...heights) <= 1, String(heights));
  await f.select(4, 9);
  await t.frames();
  assert.equal(await f.root.locator(".cm-cursor-primary").count(), 0);
  assert.ok(await f.root.locator(".cm-selectionBackground").count());
  await f.expect(ALEX.text, ALEX.mentions);
});

eachKind("a chip is one character for keys and clicks", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(4);
  await t.press("ArrowRight");
  assert.deepEqual(await f.selection(), [9, 9]);
  await t.press("ArrowLeft");
  assert.deepEqual(await f.selection(), [4, 4]);
  await t.press("Shift+ArrowRight");
  assert.deepEqual(await f.selection(), [4, 9]);
  await t.press("ArrowLeft");
  const chip = f.root.locator(".chat-composer-mention");
  await chip.scrollIntoViewIfNeeded();
  const box = await chip.boundingBox();
  for (const ratio of [0.2, 0.5, 0.8]) {
    await t.page.mouse.click(box.x + box.width * ratio, box.y + box.height / 2);
    const [start, end] = await f.selection();
    assert.ok(start === end && [4, 9].includes(start), `a click at ${ratio} goes to ${start}`);
  }
  await chip.dblclick();
  assert.deepEqual(await f.selection(), [4, 9]);
  await f.select(6);
  assert.ok([4, 9].includes((await f.selection())[0]));
  await f.select(0, 6);
  assert.deepEqual(await f.selection(), [0, 9]);
  await f.expect(ALEX.text, ALEX.mentions);
});

eachKind("a chip is deleted whole, and undo brings it back", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  const at = (start) => [mention("alex-one", start, start + 5)];
  await f.select(4);
  await t.type("Hi ");
  await f.expect("Ask Hi @Alex after", at(7));
  await f.select(12);
  await t.type("!");
  await f.expect("Ask Hi @Alex! after", at(7));
  await f.select(12);
  await t.type("s");
  await f.expect("Ask Hi @Alex s! after", at(7));
  await t.press("Backspace", "Backspace");
  await f.expect("Ask Hi @Alex! after", at(7));
  await f.select(12);
  await t.press("Backspace");
  await f.expect("Ask Hi ! after");
  assert.deepEqual(await f.people(), []);
  await t.undo();
  await f.expect("Ask Hi @Alex! after", at(7));
  assert.deepEqual(await f.people(), ["@Alex"]);
  await t.redo();
  await f.expect("Ask Hi ! after");
  assert.ok(await f.content.evaluate((content) => content === document.activeElement));
});

eachKind("copy and cut give plain text and the person", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(4, 9);
  assert.equal((await f.clipboard("copy"))["text/plain"], "@Alex");
  const cut = await f.clipboard("cut");
  assert.equal(cut["text/plain"], "@Alex");
  assert.deepEqual(JSON.parse(cut[MENTIONS]), [mention("alex-one")]);
  await f.expect("Ask  after");
  await f.clipboard("paste", { "text/plain": "@Alex" });
  await f.expect(ALEX.text);
  await f.select(4, 9);
  await f.clipboard("paste", cut);
  await f.expect(ALEX.text, ALEX.mentions);
  assert.deepEqual(await f.people(), ["@Alex"]);
});

check("chat: the keys of the system copy, cut and paste a person", async (t) => {
  const f = await t.open({ ...ALEX });
  await f.select(4, 9);
  await t.press(`${MOD}+x`);
  await f.expect("Ask  after");
  assert.equal(await t.page.evaluate(() => navigator.clipboard.readText()), "@Alex");
  await t.press(`${MOD}+v`);
  await f.expect(ALEX.text, ALEX.mentions);
  await t.undo();
  await f.expect("Ask  after");
});

check("chat: keys and input methods reach the owner, and a locked text stays", async (t) => {
  const f = await t.open({ ...ALEX });
  await f.select(ALEX.text.length);
  await t.type("!");
  await t.press("Enter");
  assert.deepEqual(await f.call("sent"), [{ draft: `${ALEX.text}!`, mentions: ALEX.mentions }]);
  await f.expect("");
  await t.undo();
  await f.expect("");
  await f.restore(ALEX.text, ALEX.mentions);
  await until("the chip", f.people, ["@Alex"]);
  await f.call("lock", true);
  await until("read-only", () => f.content.getAttribute("contenteditable"), "false");
  assert.equal(await f.content.getAttribute("aria-readonly"), "true");
  await t.type("x");
  await f.expect(ALEX.text, ALEX.mentions);
  await f.call("lock", false);
  await until("editable", () => f.content.getAttribute("contenteditable"), "true");
  await f.select(0);
  await f.call("allow", false);
  await until("disabled", () => f.content.getAttribute("aria-disabled"), "true");
  assert.equal(await f.content.evaluate((content) => content === document.activeElement), false);
});

check("chat: a locked text takes neither a paste nor a composition", async (t) => {
  for (const lock of ["lock", "allow"]) {
    await t.clear();
    const f = await t.open({ ...ALEX });
    await f.call("select", 9);
    await f.call(lock, lock === "lock");
    await until("locked", () => f.view((view) => view.state.readOnly));
    await f.clipboard("paste", BOB);
    await f.view(composition, ["", null]);
    await f.expect(ALEX.text, ALEX.mentions);
  }
});

eachKind("the caret stays in view when the field gets very low", async (t, kind) => {
  const text = `@Alex ${"word ".repeat(160)}`;
  const f = await t.open({ kind, text, mentions: FIRST.mentions });
  await f.select(text.length);
  await t.frames();
  await f.view((view) =>
    Object.assign(view.dom.style, {
      height: "25px",
      minHeight: "25px",
      maxHeight: "25px",
      paddingBlock: "2px",
    }),
  );
  await until("the caret in view", () =>
    f.view((view) => {
      const caret = view.coordsAtPos(view.state.selection.main.head);
      const scroll = view.scrollDOM.getBoundingClientRect();
      return caret.top >= scroll.top - 1 && caret.bottom <= scroll.bottom + 1;
    }),
  );
});

eachKind("Delete removes the chip after the caret whole", async (t, kind) => {
  const f = await t.open({ kind, ...ALEX });
  await f.select(4);
  await t.press("Delete");
  await f.expect("Ask  after");
  assert.deepEqual(await f.selection(), [4, 4]);
});

check(
  "chat: the editor grows to its limit, scrolls, and keeps the colour of a selection",
  async (t) => {
    const text = `Ask @Alex after ${"long words ".repeat(60)}`;
    const f = await t.open({ text, mentions: ALEX.mentions });
    await f.root.evaluate((stage) => (stage.style.width = "260px"));
    await t.frames();
    const height = () =>
      f.root.locator(".cm-editor").evaluate((e) => e.getBoundingClientRect().height);
    const before = await height();
    const { line, scrolls } = await f.view((view) => ({
      line: Number.parseFloat(getComputedStyle(view.dom).lineHeight),
      scrolls: view.scrollDOM.scrollHeight > view.scrollDOM.clientHeight,
    }));
    assert.ok(before <= line * 6 + 13, `${before} for lines of ${line}`);
    assert.equal(scrolls, true);
    await f.select(text.length);
    await until("the caret in view", () =>
      f.view(
        (view) =>
          view.coordsAtPos(view.state.doc.length).bottom <=
          view.scrollDOM.getBoundingClientRect().bottom + 1,
      ),
    );
    await f.select(0, 3);
    await t.frames();
    const colours = () =>
      f.root.evaluate((stage) => {
        const probe = document.createElement("i");
        probe.style.backgroundColor = "var(--selection-bg)";
        stage.append(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return (
          getComputedStyle(stage.querySelector(".cm-selectionBackground")).backgroundColor ===
          expected
        );
      });
    assert.equal(await colours(), true);
    await f.content.evaluate((content) => content.blur());
    await t.frames();
    assert.equal(await colours(), true);
    await f.root.evaluate((stage) => {
      stage.style.maxWidth = "none";
      stage.style.width = "1000px";
    });
    await f.restore("Ask @Alex after a few words", ALEX.mentions);
    await until("shrinks", async () => (await height()) < before);
  },
);

check("chat: a long name wraps, and a short chip keeps the height of the line", async (t) => {
  const name = "@Alexandra Beatriz de Albuquerque Monteiro-Silva";
  const long = await t.open({ text: `${name} `, mentions: [mention("alex", 0, name.length)] });
  await long.root.evaluate((stage) => (stage.style.width = "230px"));
  await t.frames();
  const wrapped = await long.view((view) => {
    const chip = view.dom.querySelector(".chat-composer-mention");
    const box = chip.getBoundingClientRect();
    return {
      text: chip.textContent,
      inside: box.right <= view.contentDOM.getBoundingClientRect().right + 1,
      lines: box.height > 30,
      scrolls: view.scrollDOM.scrollWidth > view.scrollDOM.clientWidth + 1,
    };
  });
  assert.deepEqual(wrapped, { text: name, inside: true, lines: true, scrolls: false });
  const short = await t.open({ ...ALEX });
  const plain = await t.open({ text: "[a](/chat?session=main)", mentions: [] }, { mounted: true });
  await t.frames();
  const lineOf = (f) =>
    f.view((view) => {
      const bottom = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().bottom;
      };
      const line = view.dom.querySelector(".cm-line");
      const chip = line.querySelector(".chat-composer-mention");
      return {
        off: chip ? Math.abs(bottom(chip.lastElementChild) - bottom(line.firstChild)) : 0,
        height: line.getBoundingClientRect().height,
        line: Number.parseFloat(getComputedStyle(line).lineHeight),
      };
    });
  const measured = await lineOf(short);
  assert.ok(measured.off < 1, JSON.stringify(measured));
  assert.equal(measured.height, measured.line);
  const session = await lineOf(plain);
  assert.equal(session.height, session.line);
});

check("chat: redo of a completion keeps both people", async (t) => {
  for (const typed of ["@", "@Bea "]) {
    await t.clear();
    const f = await t.open({ text: "@Ira  notes", mentions: [mention("ira", 0, 4)] });
    const first = mention("ira", 0, 4);
    const second = mention("bea", 5, 9);
    await f.select(5);
    await t.type(typed);
    if (typed.length > 1) {
      await f.select(6);
      await f.textarea.dispatchEvent("pointerup");
    }
    await f.root.getByRole("option", { name: /Bea/u }).waitFor();
    await t.press("ArrowDown");
    await f.root.getByRole("option", { name: /Bea/u, selected: true }).waitFor();
    await t.press("Tab");
    await f.expect("@Ira @Bea  notes", [first, second]);
    await t.undo();
    await f.expect(`@Ira ${typed} notes`, [first]);
    await t.redo();
    await f.expect("@Ira @Bea  notes", [first, second]);
    const [caret, end] = await f.selection();
    assert.equal(caret, end);
    assert.ok([5, 9, 10].includes(caret), `the caret is at ${caret}`);
  }
});

check("chat: undo ends at a text that was replaced from outside", async (t) => {
  const f = await t.open();
  await f.select(0);
  await t.type("already sent");
  await f.restore("@Alex ", FIRST.mentions);
  await f.mounted();
  await f.select(6);
  await t.undo();
  await f.expect("@Alex ", FIRST.mentions);
});

check("chat: the styles of the editor are added once", async (t) => {
  const styles = () =>
    t.page.evaluate(() =>
      [...document.head.querySelectorAll("style")]
        .map(({ textContent }) => textContent)
        .filter((text) => text.includes(".chat-composer-mention"))
        .join("\n"),
    );
  await t.open({ ...ALEX });
  const initial = await styles();
  assert.match(initial, /chat-composer-mention/u);
  for (const kind of ["new-session", "chat", "new-session"]) {
    await t.clear();
    const f = await t.open({ kind, ...ALEX });
    const look = await f.root
      .locator(".chat-composer-mention")
      .evaluate((chip) => [
        getComputedStyle(chip).display,
        getComputedStyle(chip.querySelector(".markdown-person-reference__avatar")).userSelect,
      ]);
    assert.deepEqual(look, ["inline-block", "text"]);
    assert.equal(await styles(), initial);
  }
});

// -------------------------------------------------------- composer-editor-callers.browser.test.ts

for (const kind of ["an edit", "a rewrite"]) {
  check(`chat: a shell variable keeps the textarea, and ${kind} makes it a skill`, async (t) => {
    const initial = `literal $HOME ${"ordinary prose ".repeat(4600)}`;
    const f = await t.open({ text: initial });
    await f.select(initial.length);
    await t.type("abc");
    const middle = initial.indexOf("prose");
    await f.select(middle);
    await t.type("long ");
    const edited = `${initial.slice(0, middle)}long ${initial.slice(middle)}abc`;
    assert.equal((await f.value()).draft, edited);
    assert.equal(await f.isMounted(), false);
    await t.page.evaluate(() => composerChips.setSkills([["home", "Home skill"]]));
    const start = initial.indexOf("$HOME");
    if (kind === "an edit") {
      await f.select(start + 1, start + 5);
      await t.type("home ");
      assert.equal((await f.value()).draft, edited.replace("$HOME", "$home "));
    } else {
      await f.select(edited.length);
      await f.textarea.evaluate(
        (field, next) => {
          field.addEventListener(
            "beforeinput",
            () => {
              field.value = next;
              field.setSelectionRange(next.length, next.length);
            },
            { once: true },
          );
        },
        edited.replace("$HOME", "$home"),
      );
      await t.type("z");
      assert.equal((await f.value()).draft, `${edited.replace("$HOME", "$home")}z`);
    }
    await f.mounted();
    await until("the skill", () =>
      t.page.evaluate(
        ([at, from]) => composerChips.editor(at).isAtomicRange(from, from + 5),
        [f.index, start],
      ),
    );
    await f.select(start);
    await until("the chip", f.skills, ["Home skill"]);
  });
}

eachKind(
  "the editor scrolls itself, without fades and events for the textarea",
  async (t, kind) => {
    const text = `@Alex\n${"A long draft line.\n".repeat(40)}`;
    const f = await t.open({ kind, text, mentions: FIRST.mentions });
    const result = await t.page.evaluate(async (at) => {
      const field = composerChips.textarea(at);
      const editor = composerChips.editor(at);
      const port = editor.scrollElement;
      const forwarded = [];
      const fades = [];
      const dispatch = field.dispatchEvent.bind(field);
      field.dispatchEvent = (event) => {
        if (event.type === "scroll") forwarded.push(event.type);
        return dispatch(event);
      };
      const observer = new MutationObserver((records) =>
        fades.push(...records.filter(({ attributeName }) => attributeName.includes("fade"))),
      );
      [field, editor.element].forEach((element) => observer.observe(element, { attributes: true }));
      const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 30)));
      const seen = [];
      for (const fraction of [1, 0]) {
        port.scrollTop = (port.scrollHeight - port.clientHeight) * fraction;
        await frame();
        seen.push([
          field.hidden,
          field.hasAttribute("data-composer-overflow"),
          editor.element.hasAttribute("data-composer-overflow"),
          getComputedStyle(editor.element).maskImage,
          getComputedStyle(port).maskImage,
        ]);
      }
      observer.disconnect();
      delete field.dispatchEvent;
      return { forwarded, fades: fades.length, seen };
    }, f.index);
    const each = [true, true, true, "none", "none"];
    assert.deepEqual(result, { forwarded: [], fades: 0, seen: [each, each] });
    await f.select(text.length);
    await t.type(":smi");
    await until("the caret in view", () =>
      f.view((view) => {
        const token = view.coordsAtPos(view.state.doc.length);
        const port = view.scrollDOM.getBoundingClientRect();
        return token !== null && token.bottom > port.top && token.top < port.bottom;
      }),
    );
    if (kind === "chat") {
      await until("an option", () =>
        f.textarea.getAttribute("aria-activedescendant").then(Boolean),
      );
      await f.view((view) => (view.scrollDOM.scrollTop = 0));
      await until("no option", () => f.textarea.getAttribute("aria-activedescendant"), null);
    }
  },
);

check("chat: the textarea fades, and the editor knows its overflow", async (t) => {
  const long = `@Alex\n${"A long draft line.\n".repeat(40)}`;
  const f = await t.open({ text: long });
  const fades = () =>
    f.textarea.evaluate((field) =>
      ["data-scroll-fade-top", "data-scroll-fade-bottom"].map((name) => field.hasAttribute(name)),
    );
  await until("scrolls", () =>
    f.textarea.evaluate((field) => field.scrollHeight > field.clientHeight),
  );
  await f.textarea.evaluate((field) => (field.scrollTop = field.scrollHeight));
  await until("a fade at the top", fades, [true, false]);
  await f.textarea.evaluate((field) => (field.scrollTop = 0));
  await until("a fade at the bottom", fades, [false, true]);
  await f.restore(long, FIRST.mentions);
  await f.mounted();
  const overflow = (expected) =>
    until(
      `overflow ${expected}`,
      () =>
        t.page.evaluate((at) => {
          const field = composerChips.textarea(at);
          const { scrollElement, element } = composerChips.editor(at);
          return [
            scrollElement.scrollHeight > scrollElement.clientHeight + 1,
            field.hasAttribute("data-composer-overflow"),
            element.hasAttribute("data-composer-overflow"),
          ];
        }, f.index),
      [expected, expected, expected],
    );
  await overflow(true);
  await f.restore("@Alex", FIRST.mentions);
  await overflow(false);
  await f.select(5);
  for (let line = 0; line < 12; line += 1) {
    await t.type("line");
    await t.press("Shift+Enter");
  }
  await overflow(true);
  await f.select(5, (await f.value()).draft.length);
  await t.press("Backspace");
  await overflow(false);
  const width = (value) => f.root.evaluate((stage, next) => (stage.style.width = next), value);
  await f.root.evaluate((stage) => (stage.style.maxWidth = "none"));
  await width("320px");
  await f.restore(`@Alex ${"wrapped words ".repeat(32)}`, FIRST.mentions);
  await overflow(true);
  await width("1200px");
  await overflow(false);
  await width("320px");
  await overflow(true);
});

const countReads = (t, f, text, action) =>
  t.page.evaluate(`(async () => {
    const value = ${JSON.stringify(text)};
    const { Text } = await composerChips.state();
    const { charCodeAt } = String.prototype;
    const { toString } = Text.prototype;
    const offsets = [];
    let texts = 0;
    String.prototype.charCodeAt = function (offset) {
      if (String(this) === value) offsets.push(offset);
      return charCodeAt.call(this, offset);
    };
    Text.prototype.toString = function () {
      const result = toString.call(this);
      texts += result === value ? 1 : 0;
      return result;
    };
    try {
      (${action})(composerChips.editor(${f.index}));
    } finally {
      String.prototype.charCodeAt = charCodeAt;
      Text.prototype.toString = toString;
    }
    return { texts, offsets };
  })()`);

eachKind("the people are checked once for each change", async (t, kind) => {
  const f = await t.open({ kind, text: "@Alex", mentions: FIRST.mentions });
  assert.deepEqual(await countReads(t, f, "@Alex", (editor) => editor.sync()), {
    texts: 1,
    offsets: [0, 1, 2, 3, 4],
  });
  assert.deepEqual(await countReads(t, f, "@Alex!", (editor) => editor.replace("!", 5, 5)), {
    texts: 1,
    offsets: [0, 1, 2, 3, 4],
  });
  await f.expect("@Alex!", FIRST.mentions);
  await f.restore("@Alex!", [mention("alex-one"), mention("overlapping")]);
  await until("no chip for people in one place", f.people, []);
  await f.restore("@Alex!", [mention("alex-two")]);
  const id = f.root.locator(".chat-composer-mention");
  await until("the other person", () => id.getAttribute("data-profile-id"), "alex-two");
});

for (const [query, prefix] of [
  ["@Bo", ""],
  ["@Bob ", ""],
  ["@Bo", "Ask @Alex after "],
  ["@Bob ", "Ask @Alex after "],
  ["@Bo", "Use $HOME and "],
]) {
  check(`chat: undo and redo of a person chosen for "${prefix}${query}"`, async (t) => {
    const others = prefix.includes("@Alex") ? ALEX.mentions : [];
    const f = await t.open({ text: prefix.trimEnd(), mentions: others });
    await f.select(prefix.trimEnd().length);
    await t.type((prefix ? " " : "") + query);
    await f.expect(prefix + query, others);
    await f.root.getByRole("option", { name: /Bob/u }).waitFor();
    await t.press("Enter");
    const picked = [
      `${prefix}@Bob `,
      [...others, mention("bob", prefix.length, prefix.length + 4)],
    ];
    await f.expect(...picked);
    await f.mounted();
    await until("the chip", async () => (await f.people()).at(-1), "@Bob");
    assert.ok(await f.content.evaluate((content) => content === document.activeElement));
    await t.undo();
    await f.expect(prefix + query, others);
    await t.redo();
    await f.expect(...picked);
    await f.select(picked[0].length);
    await t.type("done");
    await f.expect(`${prefix}@Bob done`, picked[1]);
  });
}

eachKind("a restored draft cannot be undone", async (t, kind) => {
  const f = await t.open({ kind, text: "@Alex", mentions: FIRST.mentions });
  await f.call("focus");
  await t.undo();
  await f.expect("@Alex", FIRST.mentions);
});

eachKind(
  "a paste is plain while the editor cannot start, and a person afterwards",
  async (t, kind) => {
    const f = await t.open({ kind });
    await f.textarea.evaluate((field) => {
      Object.defineProperty(field, "parentElement", {
        configurable: true,
        get() {
          throw new Error("The editor cannot start");
        },
      });
    });
    await f.clipboard("paste", ALEX_COPY);
    await f.expect("@Alex");
    assert.equal(await f.isMounted(), false);
    await f.textarea.evaluate((field) => delete field.parentElement);
    await f.textarea.evaluate((field) => field.setSelectionRange(5, 5));
    await f.clipboard("paste", ALEX_COPY);
    await f.expect("@Alex @Alex", [mention("alex-one", 6, 11)]);
    await until("one chip", f.people, ["@Alex"]);
    await f.call("focus");
    await t.undo();
    await f.expect("@Alex");
  },
);

eachKind("a person is pasted as one edit before and after the editor is there", async (t, kind) => {
  const f = await t.open({ kind });
  assert.equal(await f.isMounted(), false);
  await f.clipboard("paste", ALEX_COPY);
  await f.expect("@Alex", FIRST.mentions);
  await f.mounted();
  await f.call("focus");
  await t.undo();
  await f.expect("");
  await t.redo();
  await f.expect("@Alex", FIRST.mentions);
  await f.select(5);
  await f.clipboard("paste", ALEX_COPY);
  const both = [mention("alex-one"), mention("alex-one", 6, 11)];
  await f.expect("@Alex @Alex", both);
  await t.undo();
  await f.expect("@Alex", FIRST.mentions);
  await t.redo();
  await f.expect("@Alex @Alex", both);
});

eachKind("it edits like a textarea, and a paste has a limit of people", async (t, kind) => {
  const f = await t.open({ kind, text: "  @Alex", mentions: [mention("alex-one", 2, 7)] });
  assert.deepEqual(
    await f.content.evaluate((content) =>
      ["spellcheck", "autocapitalize"].map((name) => content.getAttribute(name)),
    ),
    ["true", "sentences"],
  );
  await f.select(7);
  await t.press("Shift+Enter");
  await f.expect("  @Alex\n", [mention("alex-one", 2, 7)]);
  await f.restore("", []);
  await until("empty", () => f.view((view) => view.state.doc.length), 0);
  await t.undo();
  await f.expect("");
  const six = Array.from({ length: 6 }, (_, at) => mention("alex-one", at * 6, at * 6 + 5));
  const text = Array.from({ length: 6 }, () => "@Alex").join(" ");
  await f.restore(text, six);
  await until("six chips", async () => (await f.people()).length, 6);
  await f.select(text.length);
  await f.clipboard("paste", personTransfer(text, six));
  await until("ten people", async () => (await f.value()).mentions.length, 10);
  assert.deepEqual((await f.value()).mentions.slice(0, 6), six);
});

// --------------------------------------------------------- composer-editor-skills.browser.test.ts

const SKILL = "$clawhub";

check("chat: a session link shows when its code fence goes", async (t) => {
  const f = await t.open({
    text: `Use ${SKILL}\n~~~\n[Design notes](/chat?session=agent:main:design-notes)\n~~~`,
  });
  await f.mounted();
  assert.deepEqual([await f.skills(), await f.sessions()], [["ClawHub"], []]);
  await f.view((view) => {
    const fence = view.state.doc.line(2);
    view.dispatch({ changes: { from: fence.from, to: fence.to, insert: "Notes:" } });
  });
  assert.deepEqual(await f.sessions(), ["Design notes"]);
});

check("chat: the selected text is selected again with the focus", async (t) => {
  const f = await t.open({ text: `Use ${SKILL} later` });
  await f.mounted();
  const end = `Use ${SKILL} later`.length;
  await f.select(end - 5, end);
  const selected = await t.page.evaluate((at) => {
    const search = document.createElement("input");
    search.value = "find";
    composerChips.textarea(at).parentElement.after(search);
    search.focus();
    search.select();
    composerChips.focus(at);
    search.remove();
    return document.getSelection().toString();
  }, f.index);
  assert.equal(selected, "later");
});

check("chat: a skill is one piece for selection, deletion, undo and the clipboard", async (t) => {
  const f = await t.open({ text: `@Alex use ${SKILL} now`, mentions: [mention("alex-one")] });
  await until("the chip", f.skills, ["ClawHub"]);
  const icon = f.root.locator(".chat-composer-skill svg");
  assert.equal(await icon.getAttribute("aria-hidden"), "true");
  await f.select(12);
  assert.ok([10, 18].includes((await f.selection())[0]));
  await f.select(10, 18);
  assert.equal(
    await f.view((view) => {
      const { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to);
    }),
    SKILL,
  );
  await t.press(`${MOD}+c`);
  assert.equal(await t.page.evaluate(() => navigator.clipboard.readText()), SKILL);
  await t.press("Backspace");
  await f.expect("@Alex use  now", [mention("alex-one")]);
  assert.deepEqual(await f.skills(), []);
  await t.undo();
  assert.deepEqual(await f.skills(), ["ClawHub"]);
  await t.redo();
  assert.deepEqual(await f.skills(), []);
  await t.undo();
  await f.select(18);
  await t.type("please");
  await f.expect(`@Alex use ${SKILL} please now`, [mention("alex-one")]);
  assert.deepEqual([await f.skills(), await f.people()], [["ClawHub"], ["@Alex"]]);
});

check("chat: a skill becomes a chip when its name is complete, or pasted", async (t) => {
  const f = await t.open();
  await f.select(0);
  await t.type(`Use ${SKILL}`);
  assert.equal(await f.isMounted(), false);
  await t.type(" ");
  await until("the chip", f.skills, ["ClawHub"]);
  await f.expect(`Use ${SKILL} `);
  const pasted = await t.open();
  await pasted.select(0);
  await t.page.evaluate((text) => navigator.clipboard.writeText(text), SKILL);
  await t.press(`${MOD}+v`);
  await until("the pasted chip", pasted.skills, ["ClawHub"]);
  await t.undo();
  await pasted.expect("");
  await t.redo();
  await pasted.expect(SKILL);
  assert.deepEqual(await pasted.skills(), ["ClawHub"]);
});

check("chat: code, escaped dollars, variables and unknown skills stay text", async (t) => {
  const text = `$HOME $unknown \\${SKILL} \`${SKILL}\`\n\`\`\`\n${SKILL}\n\`\`\``;
  const f = await t.open({ text });
  await t.page.waitForTimeout(100);
  assert.equal(await f.isMounted(), false);
  await f.restore(`${text}\n${SKILL} `);
  await until("one chip", f.skills, ["ClawHub"]);
});

for (const prefix of [
  `${SKILL} `,
  `\`code\` ${SKILL} prose `,
  `~~~\ncode\n~~~\n\n${SKILL} prose `,
]) {
  check(`chat: typing keeps the chip of ${JSON.stringify(prefix)}`, async (t) => {
    const f = await t.open({ text: prefix });
    await until("the chip", f.skills, ["ClawHub"]);
    await f.view((view, _given, { StateEffect }) => {
      view.dom.querySelector(".chat-composer-skill").same = true;
      window.echoes = 0;
      view.dispatch({
        effects: StateEffect.appendConfig.of(
          view.constructor.updateListener.of((update) => {
            window.echoes += update.transactions.filter(
              (transaction) => !transaction.docChanged && transaction.isUserEvent("input.complete"),
            ).length;
          }),
        ),
      });
      window.scans = 0;
      const { matchAll } = String.prototype;
      window.restoreMatchAll = () => (String.prototype.matchAll = matchAll);
      String.prototype.matchAll = function (pattern) {
        // The probe of the skill menu is not part of the editor.
        window.scans += String(pattern).startsWith("/\\$") ? 1 : 0;
        return matchAll.call(this, pattern);
      };
    });
    await f.select(prefix.length);
    await t.type("Look for a useful skill.");
    const { scans, echoes } = await t.page.evaluate(() => {
      window.restoreMatchAll();
      return { scans: window.scans, echoes: window.echoes };
    });
    await f.expect(`${prefix}Look for a useful skill.`);
    assert.deepEqual({ scans, echoes }, { scans: 0, echoes: 0 });
    assert.ok(await f.root.locator(".chat-composer-skill").evaluate((chip) => chip.same));
  });
}

for (const rich of [false, true]) {
  check(`chat: a typed skill becomes a chip when the caret leaves it, rich=${rich}`, async (t) => {
    const start = rich ? "@Alex " : "";
    const people = rich ? FIRST.mentions : [];
    const f = await t.open({ text: start, mentions: people });
    await f.select(start.length);
    await t.type(`Use ${SKILL}`);
    assert.deepEqual(await f.skills(), []);
    // The list of skills is open, and takes the arrow keys only up and down.
    for (let step = 0; step < SKILL.length; step += 1) await t.press("ArrowLeft");
    await until("the chip", f.skills, ["ClawHub"]);
    if (!rich) {
      await t.undo();
      await f.expect(`Use ${SKILL.slice(0, -1)}`);
      await t.redo();
      await f.expect(`Use ${SKILL}`);
    }
  });
}

check("chat: a skill is found by its own name, never by its label", async (t) => {
  await t.page.evaluate(() =>
    composerChips.setSkills([
      ["alias_owner", "foo_bar"],
      ["foo-bar", "Hyphen skill"],
      ["foo_bar", "Underscore skill"],
    ]),
  );
  const f = await t.open({ text: "$foo-bar $foo_bar $Hyphen-skill " });
  await until("the chips", f.skills, ["Hyphen skill", "Underscore skill"]);
});

check("chat: the chips follow the list of skills", async (t) => {
  const f = await t.open({ text: "Use $later now" });
  await t.page.waitForTimeout(100);
  assert.equal(await f.isMounted(), false);
  const install = (...skills) => t.page.evaluate((list) => composerChips.setSkills(list), skills);
  await install(["later", "First label"]);
  await until("the first label", f.skills, ["First label"]);
  await f.select(0, 3);
  await install(["later", "Renamed label"]);
  await until("the other label", f.skills, ["Renamed label"]);
  await install();
  await until("no chip", f.skills, []);
  await f.expect("Use $later now");
  assert.deepEqual(await f.selection(), [0, 3]);
});

check("chat: indentation turns a skill into code", async (t) => {
  const f = await t.open({ text: `Intro\n\n  ${SKILL}` });
  await until("the chip", f.skills, ["ClawHub"]);
  await f.view((view) =>
    view.dispatch({
      changes: [
        { from: 7, insert: " " },
        { from: 8, insert: " " },
      ],
    }),
  );
  await f.expect(`Intro\n\n    ${SKILL}`);
  assert.deepEqual(await f.skills(), []);
});

// ----------------------------------------------------------- composer-editor-drag.browser.test.ts

const TWO = {
  text: "@Alex + @Alex done ",
  mentions: [mention("alex-one"), mention("alex-two", 8, 13)],
};

/** Drags the first person of one composer to a position in another. */
const drag = (t, source, target, { copy = false, position } = {}) =>
  t.page.evaluate(
    async ([from, to, copies, at]) => {
      const view = await composerChips.view(from);
      const other = await composerChips.view(to);
      composerChips.focus(from);
      composerChips.select(from, 0, 5);
      const options = {
        bubbles: true,
        cancelable: true,
        dataTransfer: new DataTransfer(),
        ctrlKey: copies,
        altKey: copies,
      };
      view.contentDOM.dispatchEvent(new DragEvent("dragstart", options));
      const end = other.coordsAtPos(at ?? other.state.doc.length);
      const point = { clientX: end.left + 1, clientY: (end.top + end.bottom) / 2 };
      other.contentDOM.dispatchEvent(new DragEvent("drop", { ...options, ...point }));
      view.contentDOM.dispatchEvent(new DragEvent("dragend", options));
    },
    [source.index, target.index, copy, position],
  );

for (const copy of [false, true]) {
  eachKind(`a drag keeps apart two people with one name, copy=${copy}`, async (t, kind) => {
    const f = await t.open({ kind, ...TWO });
    await drag(t, f, f, { copy });
    const moved = copy
      ? ["@Alex + @Alex done @Alex", [...TWO.mentions, mention("alex-one", 19, 24)]]
      : [" + @Alex done @Alex", [mention("alex-two", 3, 8), mention("alex-one", 14, 19)]];
    await f.expect(...moved);
    await f.call("focus");
    await t.undo();
    await f.expect(TWO.text, TWO.mentions);
    await t.redo();
    await f.expect(...moved);
  });
}

check("chat: a person is dragged into another composer", async (t) => {
  const source = await t.open({ ...TWO });
  const three = [mention("alex-three", 3, 8)];
  const target = await t.open({ text: "To @Alex then ", mentions: three });
  await drag(t, source, target);
  await source.expect(TWO.text, TWO.mentions);
  const dropped = ["To @Alex then @Alex", [...three, mention("alex-one", 14, 19)]];
  await target.expect(...dropped);
  await target.call("focus");
  await t.undo();
  await target.expect("To @Alex then ", three);
  await t.redo();
  await target.expect(...dropped);
});

check("chat: a dropped person gets a space beside a word", async (t) => {
  const source = await t.open({ ...FIRST });
  const target = await t.open({
    text: "Tail @Alex endword",
    mentions: [mention("alex-two", 5, 10)],
  });
  await drag(t, source, target);
  await target.expect("Tail @Alex endword @Alex", [
    mention("alex-two", 5, 10),
    mention("alex-one", 19, 24),
  ]);
});

check("chat: a drop on its own selection changes nothing", async (t) => {
  const f = await t.open({ ...TWO });
  await drag(t, f, f, { position: 5 });
  await f.expect(TWO.text, TWO.mentions);
});

check("chat: the grabbed selection is dragged, also after a fast first move", async (t) => {
  const f = await t.open({ ...TWO });
  await f.select(0, 7);
  const result = await f.view((view) => {
    const grab = view.coordsAtPos(6);
    const pointer = { bubbles: true, cancelable: true, clientY: (grab.top + grab.bottom) / 2 };
    const at = (left) => ({ ...pointer, clientX: left + 1 });
    view.contentDOM.dispatchEvent(new MouseEvent("mousedown", { ...at(grab.left), detail: 1 }));
    document.dispatchEvent(new MouseEvent("mousemove", { ...at(grab.left + 59), buttons: 1 }));
    const from = view.state.selection.main.from;
    const dataTransfer = new DataTransfer();
    view.contentDOM.dispatchEvent(new DragEvent("dragstart", { ...pointer, dataTransfer }));
    const end = view.coordsAtPos(view.state.doc.length);
    view.contentDOM.dispatchEvent(new DragEvent("drop", { ...at(end.left), dataTransfer }));
    document.dispatchEvent(new MouseEvent("mouseup", pointer));
    return from;
  });
  assert.equal(result, 6);
  await f.expect(" @Alex done @Alex +", [mention("alex-two", 1, 6), mention("alex-one", 12, 17)]);
});

check("chat: a press without a drag forgets the grabbed selection", async (t) => {
  const f = await t.open({ ...TWO });
  await f.select(0, 7);
  await f.view((view) => {
    const grab = view.coordsAtPos(6);
    const pointer = { bubbles: true, cancelable: true, clientY: (grab.top + grab.bottom) / 2 };
    view.contentDOM.dispatchEvent(
      new MouseEvent("mousedown", { ...pointer, clientX: grab.left + 1, detail: 1 }),
    );
    document.dispatchEvent(new MouseEvent("mouseup", pointer));
  });
  await f.select(8, 13);
  const dragged = await f.view((view) => {
    const dataTransfer = new DataTransfer();
    view.contentDOM.dispatchEvent(
      new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer }),
    );
    return [dataTransfer.getData("text/plain"), view.state.selection.main.from];
  });
  assert.deepEqual(dragged, ["@Alex", 8]);
});

eachKind("Tab leaves the editor in one step", async (t, kind) => {
  const f = await t.open({ kind, ...FIRST });
  await f.root.evaluate((stage) => {
    const button = document.createElement("button");
    button.id = "after-composer";
    stage.after(button);
  });
  await f.select(6);
  await t.press("Tab");
  const active = await t.page.evaluate(() => document.activeElement.id);
  await t.page.evaluate(() => document.querySelector("#after-composer").remove());
  assert.equal(active, "after-composer");
});

// ------------------- composer-native-drop.browser.test.ts, composer-editor-focus-drop.browser.test.ts

async function nativeDrop(t, f, position, data) {
  const point = await f.textarea.evaluate((field, at) => {
    field.style.cssText = "font: 16px/24px monospace; padding: 0; width: 400px; height: 80px";
    field.scrollIntoView({ block: "center" });
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    const context = document.createElement("canvas").getContext("2d");
    context.font = "16px monospace";
    const box = field.getBoundingClientRect();
    const { width } = context.measureText(field.value.slice(0, at));
    return { x: box.left + width + 1, y: box.top + 12 };
  }, position);
  const cdp = await t.context.newCDPSession(t.page);
  const items = Object.entries(data).map(([mimeType, value]) => ({ mimeType, data: value }));
  for (const type of ["dragEnter", "dragOver", "drop"]) {
    await cdp.send("Input.dispatchDragEvent", {
      type,
      ...point,
      data: { dragOperationsMask: 1, items },
    });
  }
}

for (const initial of ["", "helloWorld"]) {
  eachKind(`the first person that is dropped into "${initial}" stays one`, async (t, kind) => {
    const f = await t.open({ kind, text: initial });
    await f.textarea.evaluate((field) => {
      window.beforeInputs = [];
      field.addEventListener(
        "beforeinput",
        ({ isTrusted, inputType }) =>
          window.beforeInputs.push([
            isTrusted,
            field.selectionStart,
            field.selectionEnd,
            inputType,
          ]),
        { capture: true },
      );
    });
    const at = initial ? 5 : 0;
    await nativeDrop(t, f, at, ALEX_COPY);
    await until("the drop", () => t.page.evaluate(() => window.beforeInputs), [
      [true, at, at, "insertFromDrop"],
    ]);
    const after = initial
      ? ["hello @Alex World", [mention("alex-one", 6, 11)]]
      : ["@Alex", [mention("alex-one")]];
    await f.expect(...after);
    await until("the chip", f.people, ["@Alex"]);
    await f.call("focus");
    await t.undo();
    await f.expect(initial);
    await t.redo();
    await f.expect(...after);
  });
}

eachKind("text is dropped into the textarea as it is", async (t, kind) => {
  const f = await t.open({ kind, text: "helloWorld" });
  await nativeDrop(t, f, 5, { "text/plain": "@Alex" });
  await f.expect("hello@AlexWorld");
  assert.equal(await f.isMounted(), false);
});

eachKind("text is dropped into the editor, and a file is left to the page", async (t, kind) => {
  const f = await t.open({ kind, ...FIRST });
  const drop = (file) =>
    f.root.evaluate(async (stage, withFile) => {
      const content = stage.querySelector(".cm-content");
      const dataTransfer = new DataTransfer();
      if (withFile) {
        dataTransfer.items.add(new File(["FILE_CONTENT"], "audit.txt", { type: "text/plain" }));
      } else {
        dataTransfer.setData("text/plain", "Dropped words ");
      }
      let arrived = false;
      stage.addEventListener("drop", () => (arrived = true), { once: true });
      const { left, top } = content.getBoundingClientRect();
      const point = { clientX: left + 4, clientY: top + 4 };
      content.dispatchEvent(
        new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer, ...point }),
      );
      await new Promise((done) => setTimeout(done, 100));
      return arrived;
    }, file);
  assert.equal(await drop(true), true);
  await f.expect(FIRST.text, FIRST.mentions);
  await drop(false);
  const { draft, mentions } = await f.value();
  assert.ok(draft.includes("Dropped words ") && draft.includes("@Alex"), draft);
  assert.equal(mentions.length, 1);
});

// ---------------------------------------------------- new-session/composer-editor.browser.test.ts

check("new-session: the history belongs to one draft", async (t) => {
  const f = await t.open({ kind: "new-session", ...FIRST });
  const focused = () =>
    t.page.evaluate((at) => {
      const field = composerChips.textarea(at);
      const target = composerChips.editor(at)?.focusElement ?? field;
      return target === document.activeElement;
    }, f.index);
  await f.select(6);
  await t.type("x");
  await f.expect("@Alex x", FIRST.mentions);
  await t.undo();
  await f.expect("@Alex ", FIRST.mentions);
  await t.redo();
  await f.expect("@Alex x", FIRST.mentions);
  const owner = (key, text) =>
    t.page.evaluate(([id, message]) => composerChips.changeOwner(id, message), [key, text]);
  await owner("draft:two", "New route draft");
  await until("the next draft", () => f.textarea.inputValue(), "New route draft");
  assert.equal(await f.isMounted(), false);
  await until("the focus", focused);
  await t.undo();
  await f.expect("New route draft");
  const other = t.page.locator("#other-control");
  await f.root.evaluate((stage) => {
    const button = document.createElement("button");
    button.id = "other-control";
    button.textContent = "Other";
    stage.after(button);
  });
  await other.click();
  await owner("draft:three", "Third draft");
  await until("the third draft", () => f.textarea.inputValue(), "Third draft");
  await t.frames();
  assert.equal(await t.page.evaluate(() => document.activeElement.id), "other-control");
  await other.evaluate((button) => button.remove());
});

// ------------------------------------------------------------------------------------ The lazy load

check(
  "the textarea stays when the editor cannot be loaded, and the next edit tries again",
  async (t) => {
    const page = await t.context.newPage();
    let blocked = true;
    const aborted = [];
    await page.route("**/*.js", async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (blocked && body.includes("markdown-person-reference chat-composer-mention")) {
        aborted.push(route.request().url());
        return route.abort();
      }
      return route.fulfill({ response, body });
    });
    await page.goto(t.address);
    await page.locator("[data-gallery-ready]").waitFor();
    await until("a try", () => aborted.length > 0);
    await page.evaluate(() => composerChips.open({ text: "Ask @Alex", mentions: [] }));
    const field = page.locator("#stage-0 textarea");
    await page.evaluate(() =>
      composerChips.restore(0, "Ask @Alex", [{ profileId: "alex", start: 4, end: 9 }]),
    );
    await field.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" now");
    assert.equal(await field.inputValue(), "Ask @Alex now");
    assert.equal(await page.locator(".cm-editor").count(), 0);
    assert.equal(await field.isVisible(), true);
    blocked = false;
    // A try that is still running now fails too. The edit after it starts the next one.
    let typed = "Ask @Alex now";
    const edit = async () => {
      await page.keyboard.type("!");
      typed += "!";
      await page.waitForTimeout(400);
      return page.locator("#stage-0 .cm-editor").count();
    };
    await until("the editor", edit, 1, 20000);
    await edit();
    await until("the text", () => page.evaluate(() => composerChips.value(0)), {
      draft: typed,
      mentions: [mention("alex", 4, 9)],
    });
    await page.close();
  },
);

async function serve() {
  const { applyControlUiSecurityHeaders, buildControlUiCspHeader, computeInlineScriptHashes } =
    await import(pathToFileURL(path.join(projectRoot, "../src/gateway/control-ui-csp.ts")).href);
  const types = { ".css": "text/css", ".html": "text/html", ".js": "text/javascript" };
  const index = fs.readFileSync(path.join(pages, "index.html"), "utf8");
  const policy = buildControlUiCspHeader({ inlineScriptHashes: computeInlineScriptHashes(index) });
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const file = path.join(pages, path.normalize(pathname === "/" ? "/index.html" : pathname));
    applyControlUiSecurityHeaders(response);
    if (!file.startsWith(pages + path.sep) || !fs.existsSync(file)) {
      response.writeHead(404).end();
      return;
    }
    if (file.endsWith(".html")) response.setHeader("Content-Security-Policy", policy);
    response.setHeader("Content-Type", types[path.extname(file)] ?? "application/octet-stream");
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

const server = await serve();
const browser = await launchChromium();
let failures = 0;
try {
  const address = `http://127.0.0.1:${server.address().port}/?section=composer-chips&mode=light&theme=claw&bare=`;
  const context = await browser.newContext({
    viewport: { width: 1000, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  const problems = [];
  // Not a failure: the source's observer of the overflow changes the width of the scroller, which
  // the editor of the source observes too. The browser reports the size one frame later.
  const isProblem = (text) => !text.includes("ResizeObserver loop completed");
  page.on("pageerror", (error) => problems.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && isProblem(message.text())) problems.push(message.text());
  });
  await page.goto(address);
  await page.locator("[data-gallery-ready]").waitFor();
  const selected = Object.entries(checks).filter(
    ([name]) => words.length === 0 || words.some((word) => name.includes(word)),
  );
  for (const [name, run] of selected) {
    const tools = { ...createTools(page, context), address };
    problems.length = 0;
    try {
      await run(tools);
      assert.deepEqual(problems, []);
      console.log(`ok   ${name}`);
    } catch (error) {
      failures += 1;
      console.log(`FAIL ${name}\n${String(error.stack ?? error).replace(/^/gmu, "       ")}`);
    }
    await tools.clear();
  }
  console.log(`${selected.length - failures} of ${selected.length} checks passed.`);
} finally {
  await browser.close();
  server.close();
}
process.exitCode = failures ? 1 : 0;
