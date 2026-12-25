import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DIFF_SYNTAX_RUNTIME, type DiffSyntaxRuntime } from "../../tools/cards/diff-presentation";
import type { SessionDiffProps } from "./session-diff-model";
import {
  fileResult,
  flush,
  FRESH_PATCH,
  mountPanel,
  namedFileResult,
  PREFERENCES_KEY,
  prepareDiffPage,
  result,
  SNAPSHOT_PATCH,
  waitFor,
} from "./testing/diff-page";

// Port of ui/src/pages/chat/components/session-diff-panel.test.ts.

type Loader = NonNullable<SessionDiffProps["loader"]>;

prepareDiffPage();

afterEach(async () => {
  await vi.dynamicImportSettled();
  Reflect.deleteProperty(navigator, "clipboard");
});

const texts = (elements: readonly Element[]) => elements.map((element) => element.textContent);

function type(input: HTMLElement, value: string): void {
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("Not a text field.");
  }
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
}

describe("the review", () => {
  it.each(["__proto__", "constructor"])(
    "keeps the disclosure of %s when it reads again, and starts anew when it comes on screen",
    async (path) => {
      const { all, click, settled, update } = mountPanel();
      const expanded = () =>
        all(".session-diff__file-toggle").map((toggle) => toggle.getAttribute("aria-expanded"));
      update({ mobile: true, loader: async () => namedFileResult([path]) });
      await waitFor(() => expect(expanded()).toEqual(["true"]));
      click(".session-diff__file-toggle");
      expect(expanded()).toEqual(["false"]);
      update({ active: false });
      update({ active: true });
      expect(expanded()).toEqual(["false"]);

      update({ loader: async () => namedFileResult([path, "added.txt"]) });
      await waitFor(() => expect(expanded()).toEqual(["false", "true"]));
      update({ mobile: false });
      await waitFor(() => expect(expanded()).toEqual(["false", "false"]));
      click(".session-diff__file-toggle");
      expect(expanded()).toEqual(["true", "false"]);
      const original = all(".session-diff__file-toggle")[0];
      update({ loader: async () => namedFileResult([path, "added.txt"]) });
      await settled();
      expect(expanded()).toEqual(["true", "false"]);
      expect(all(".session-diff__file-toggle")[0]).toBe(original);
      update({ active: false });
      update({ active: true });
      expect(expanded()).toEqual(["false", "false"]);

      click('button[aria-label="Expand all"]');
      expect(expanded()).toEqual(["true", "true"]);
      click('button[aria-label="Collapse all"]');
      expect(expanded()).toEqual(["false", "false"]);
      update({ mobile: true });
      await waitFor(() => expect(expanded()).toEqual(["true", "true"]));
    },
  );

  it.each(["src", "__proto__"])(
    "keeps the folder %s closed when it reads again, and opens it for a search",
    async (directory) => {
      const { all, click, get, update } = mountPanel();
      const paths = ["first.ts", "Café.ts"].map((name) => `${directory}/${name}`);
      update({ mobile: false, loader: async () => namedFileResult(paths) });
      await waitFor(() => expect(all(".session-diff__file")).toHaveLength(2));
      click('button[aria-label="Changed files tree"]');
      const folder = get(`.session-diff__tree-row[title="${directory}"]`);
      folder.click();
      await waitFor(() => expect(folder.getAttribute("aria-expanded")).toBe("false"));
      update({ loader: async () => namedFileResult([...paths, `${directory}/third.ts`]) });
      await waitFor(() => expect(all(".session-diff__file")).toHaveLength(3));
      expect(folder.getAttribute("aria-expanded")).toBe("false");
      expect(folder.isConnected).toBe(true);

      click('button[aria-label="Search changed files"]');
      const search = get('input[type="search"]');
      await waitFor(() => expect(document.activeElement).toBe(search));
      type(search, "CAFÉ");
      await waitFor(() => {
        expect(folder.getAttribute("aria-expanded")).toBe("true");
        expect(all(".session-diff__tree-row")).toHaveLength(2);
      });
      search.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await waitFor(() =>
        expect(document.activeElement).toBe(get('button[aria-label="Search changed files"]')),
      );
    },
  );

  it("keeps the selection, the disclosure and the changed words of a jump in every mode", async () => {
    const { choose, click, find, get, panel, settled, update } = mountPanel({ mobile: false });
    const before = "const count = 2;";
    const after = "const count = 3;";
    update({
      loader: async () => fileResult(`@@ -1 +1 @@\n-${before}\n+${after}`, "src/Müller.ts"),
    });
    await settled();
    expect(find(".session-diff__file-body")).toBeNull();
    const file = get(".session-diff__file");
    let wasOpen = false;
    const scrollIntoView = vi.fn(() => {
      wasOpen = file.querySelector(".session-diff__file-body") !== null;
    });
    file.scrollIntoView = scrollIntoView;
    click(".session-diff__jump");
    await waitFor(() => void get("app-session-diff-jump-search input"));
    type(get("app-session-diff-jump-search input"), "Müller");
    await waitFor(() => void get('button[data-value="jump:0"]'));
    click('button[data-value="jump:0"]');
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" }));
    expect(wasOpen).toBe(true);
    expect(document.activeElement).toBe(file.querySelector(".session-diff__file-toggle"));
    await waitFor(() => expect(find(".chat-diff__change--add")?.textContent).toBe("3"));

    await choose(".session-diff__toolbar-icon", "word-diffs");
    await waitFor(() => expect(find(".chat-diff__change--add")).toBeNull());
    expect(get(".chat-diff__row--del .chat-diff__text").textContent).toBe(before);
    expect(get(".chat-diff__row--add .chat-diff__text").textContent).toBe(after);
    const stored = (): unknown => JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "null");
    expect(stored()).toMatchObject({ wordDiffs: false });
    click('button[aria-label="Wrap lines"]');
    click('button[aria-label="Diff mode: auto. Switch to next mode"]');
    click('button[aria-label="Diff mode: unified. Switch to next mode"]');
    update({ active: false });
    update({ active: true });
    await waitFor(() => expect(find(".session-diff__file-body")).toBeNull());

    update({ mobile: true });
    await waitFor(() => expect(find(".chat-diff__change--add")?.textContent).toBe("3"));
    expect(find(".session-diff--desktop")).toBeNull();
    await choose(".session-diff__toolbar-icon", "toggle-split");
    expect(stored()).toEqual({ split: true, wrap: true, mode: "split", wordDiffs: false });
    expect(panel.querySelector(".session-diff-split")).not.toBeNull();
  });

  it("closes lines that were brought in, and keeps them once on a phone", async () => {
    const text = Promise.withResolvers<string | null>();
    const { all, click, find, get, panel, settled, update } = mountPanel({
      mobile: false,
      loadFileText: () => text.promise,
      loader: async () => fileResult(SNAPSHOT_PATCH),
    });
    const lines = (wanted: string) =>
      all(".chat-diff__text").filter((element) => element.textContent === wanted);
    await settled();
    click(".session-diff__file-toggle");
    await waitFor(() => void get(".session-diff__context-toggle"));
    const toggle = get(".session-diff__context-toggle");
    toggle.click();
    toggle.click();
    text.resolve("first context\nsecond context\nsnapshot line\n");
    await waitFor(() => expect(panel.textContent).toContain("first context"));
    expect(lines("first context")).toHaveLength(1);
    expect(get(".session-diff__context-toggle").getAttribute("aria-expanded")).toBe("true");
    click(".session-diff__context-toggle");
    await waitFor(() => expect(panel.textContent).not.toContain("first context"));
    expect(panel.textContent).not.toContain("second context");
    expect(get(".chat-diff__row--add .chat-diff__text").textContent).toBe("snapshot line");
    expect(get(".chat-diff__row--del .chat-diff__text").textContent).toBe("before");
    click(".session-diff__context-toggle");
    await waitFor(() => expect(panel.textContent).toContain("first context"));

    update({ mobile: true });
    await waitFor(() => {
      expect(find(".session-diff--desktop")).toBeNull();
      expect(find(".session-diff__gap-controls")).toBeNull();
      expect(find(".chat-diff__row--skip")).toBeNull();
      for (const wanted of ["first context", "second context", "snapshot line", "before"]) {
        expect(lines(wanted)).toHaveLength(1);
      }
    });
  });

  it("does not take an incomplete answer for a checkout without changes", async () => {
    const empty = "No changes yet in this session’s checkout.";
    const incomplete = "This view doesn’t show all changes.";
    const { find, panel, settled, update } = mountPanel({
      loader: async () => ({ ...result("feature/test"), truncated: true }),
    });
    await settled();
    expect(panel.textContent).not.toContain(empty);
    expect(panel.textContent).toContain(incomplete);
    expect(find(".session-diff__file")).toBeNull();

    update({
      loader: async () => ({
        ...result("feature/test"),
        truncated: true,
        files: [
          { path: "example.txt", status: "added", additions: 0, deletions: 0, truncated: true },
        ],
      }),
    });
    await settled();
    expect(find(".session-diff__filename-label")?.textContent?.trim()).toBe("example.txt");
    expect(panel.textContent).toContain("There’s no change preview for this file.");
    expect(panel.textContent).toContain(incomplete);
    expect(panel.textContent).not.toContain(empty);

    update({ loader: async () => ({ ...fileResult(SNAPSHOT_PATCH), truncated: true }) });
    await settled();
    expect(panel.textContent).toContain("snapshot line");
    expect(panel.textContent).not.toContain("There’s no change preview for this file.");
    expect(panel.textContent).toContain(incomplete);
    expect(panel.textContent).not.toContain(empty);

    update({ loader: async () => result("feature/test") });
    await settled();
    expect(panel.textContent).toContain(empty);
    expect(panel.textContent).not.toContain(incomplete);
    expect(find(".session-diff__file")).toBeNull();
  });

  it.each([true, false])("colours the code and shows it as it is, split: %s", async (split) => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ split }));
    const patch = [
      "--- a/example.ts",
      "+++ b/example.ts",
      "@@ -1,5 +1,5 @@",
      " /* comment",
      "-old comment",
      "+new comment",
      " */",
      " ",
      '-const value = "before";',
      '+const value = "<img src=x onerror=alert(1)>";',
    ].join("\n");
    const { all, find, panel, update } = mountPanel({
      loader: async () => fileResult(patch, "example.ts"),
    });
    await waitFor(() => expect(texts(all(".tok-string")).join("")).toContain("before"));
    expect(texts(all(".tok-comment")).join("")).toContain("new comment");
    expect(find(".tok-keyword")?.textContent).toBe("const");
    expect(panel.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(find("img")).toBeNull();
    const line = split ? ".session-diff-split__text" : ".chat-diff__text";
    expect(texts(all(line))).toContain("");

    update({ loader: async () => fileResult(patch, "example.txt") });
    await waitFor(() =>
      expect(find(".session-diff__filename-label")?.textContent?.trim()).toBe("example.txt"),
    );
    expect(find(".tok-keyword")).toBeNull();
    expect(texts(all(line))).toContain("");
  });

  it.each([
    { surface: "file", failed: true, feedback: "Couldn’t copy. Try again." },
    { surface: "sync", failed: false, feedback: "Copied" },
  ])(
    "keeps the menu open and says $feedback after copying",
    async ({ surface, failed, feedback }) => {
      const writeText = failed
        ? vi.fn().mockRejectedValue(new DOMException("Clipboard access denied", "NotAllowedError"))
        : vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
      const { click, find, get } = mountPanel({
        loader: async () => ({ ...fileResult(SNAPSHOT_PATCH), root: "/workspace" }),
      });
      const trigger =
        surface === "file" ? ".session-diff__file-menu" : ".session-diff__toolbar-button";
      await waitFor(() => void get(trigger));
      click(trigger);
      const menu = get("openclaw-session-diff-menu");
      await waitFor(() =>
        expect(menu.querySelector(".session-diff-menu__surface")?.matches(":popover-open")).toBe(
          true,
        ),
      );
      const label = surface === "file" ? "Copy path" : "Checkout path";
      const button = get(`openclaw-session-diff-menu button[aria-label="${label}"]`);
      button.click();
      await waitFor(() => expect(button.getAttribute("aria-label")).toBe(feedback));

      expect(writeText).toHaveBeenCalledWith(surface === "file" ? "example.txt" : "/workspace");
      const status = button.parentElement?.querySelector<HTMLElement>('[role="status"]');
      expect(status?.textContent).toBe(feedback);
      expect(find("openclaw-session-diff-menu")).toBe(menu);
      expect(menu.querySelector(".session-diff-menu__surface")?.matches(":popover-open")).toBe(
        true,
      );
    },
  );

  it("names the values of the sync command so that git reads none as an option", async () => {
    const { click, get } = mountPanel({
      loader: async () => ({ ...result("feature/it's new"), root: "/work space/repo" }),
    });
    await waitFor(() => void get(".session-diff__toolbar-button"));
    click(".session-diff__toolbar-button");
    await waitFor(() =>
      expect(get(".session-diff-menu__copy-row.is-command code").textContent).toBe(
        `git fetch -- '/work space/repo' 'refs/heads/feature/it'\\''s new' && git checkout FETCH_HEAD`,
      ),
    );
  });

  it("opens another menu in place of the first, and gives the focus back after its action", async () => {
    const { click, find, get, settled } = mountPanel({
      loader: async () => fileResult(SNAPSHOT_PATCH),
    });
    await settled();
    const isOpen = (kind: string) =>
      find(`.session-diff-menu--${kind} .session-diff-menu__surface`)?.matches(":popover-open");
    click(".session-diff__file-menu");
    await waitFor(() => expect(isOpen("file")).toBe(true));
    const original = get(".session-diff-menu--file .session-diff-menu__surface");
    const trigger = get(".session-diff__toolbar-icon");
    trigger.click();
    await waitFor(() => expect(isOpen("view")).toBe(true));
    expect(original.isConnected).toBe(false);
    expect(find(".session-diff__file-body")).not.toBeNull();
    click('.session-diff-menu--view button[data-value="collapse-all"]');
    await waitFor(() => expect(find(".session-diff__file-body")).toBeNull());
    expect(find("openclaw-session-diff-menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("offers to change a file once the gateway allows it, and keeps the focus", async () => {
    const answer = Promise.withResolvers<boolean>();
    const canEditFile = vi.fn(() => answer.promise);
    const openFileView = vi.fn();
    const { click, find, get, settled } = mountPanel({
      mobile: false,
      loader: async () => fileResult(SNAPSHOT_PATCH, "report.md"),
      openFile: vi.fn(),
      openFileView,
      canEditFile,
    });
    await settled();
    click(".session-diff__file-menu");
    const toggle = '.session-diff-menu__surface button[data-value="toggle-file"]';
    await waitFor(() => void get(toggle));
    expect(canEditFile).toHaveBeenCalledOnce();
    expect(find('button[data-value="edit"]')).toBeNull();
    const row = get(toggle);
    row.focus();
    answer.resolve(true);
    await waitFor(() => void get('button[data-value="edit"]'));
    expect(get(toggle)).toBe(row);
    expect(document.activeElement).toBe(row);
    click('button[data-value="edit"]');
    expect(openFileView).toHaveBeenCalledExactlyOnceWith("report.md", "edit");
  });

  it("shows only the answer of the last loader", async () => {
    const first = Promise.withResolvers<SessionsDiffResult>();
    const second = Promise.withResolvers<SessionsDiffResult>();
    const firstLoader = vi.fn<Loader>(() => first.promise);
    const secondLoader = vi.fn<Loader>(() => second.promise);
    const { panel, update } = mountPanel({ loader: firstLoader });
    await waitFor(() => expect(firstLoader).toHaveBeenCalledOnce());
    expect(firstLoader).toHaveBeenCalledWith({ scope: "all" });
    update({ loader: secondLoader });
    await waitFor(() => expect(secondLoader).toHaveBeenCalledOnce());
    second.resolve(result("feature/latest"));
    await waitFor(() => expect(panel.textContent).toContain("feature/latest"));
    first.resolve(result("feature/stale"));
    await first.promise;
    flush();
    expect(panel.textContent).toContain("feature/latest");
    expect(panel.textContent).not.toContain("feature/stale");
  });

  it("brings in lines before a deletion and between changes without context", async () => {
    const patch = ["@@ -2 +1,0 @@", "-removed", "@@ -4,0 +4 @@", "+added"].join("\n");
    const { click, get, panel } = mountPanel({
      loader: async () => fileResult(patch),
      loadFileText: async () => "first line\nbetween one\nbetween two\nadded\nlast line\n",
    });
    await waitFor(() => void get(".session-diff__gap-count"));
    click(".session-diff__gap-count");
    await waitFor(() => expect(panel.textContent).toContain("first line"));
    click(".session-diff__gap-count");
    await waitFor(() => expect(panel.textContent).toContain("between two"));
    expect(panel.textContent).toContain("between one");
  });

  it("reads the changes again when the file has changed since, and brings in nothing", async () => {
    const loader = vi
      .fn<Loader>()
      .mockResolvedValueOnce(fileResult(SNAPSHOT_PATCH))
      .mockResolvedValueOnce(fileResult(FRESH_PATCH));
    const loadFileText = vi
      .fn<NonNullable<SessionDiffProps["loadFileText"]>>()
      .mockResolvedValue(["expanded current file line", "context", "snapshot line"].join("\n"));
    const { click, find, get, panel } = mountPanel({ loader, loadFileText });
    await waitFor(() => void get(".session-diff__gap-count"));
    click(".session-diff__gap-count");
    await waitFor(() => expect(panel.textContent).toContain("fresh snapshot line"));
    expect(loader).toHaveBeenCalledTimes(2);
    expect(loadFileText).not.toHaveBeenCalled();
    expect(panel.textContent).not.toContain("expanded current file line");
    expect(find(".session-diff__gap-controls")).toBeNull();
  });
});

describe("folding of code in the review", () => {
  /** Counts what the real parser is asked. */
  function countedSyntax() {
    const analyze = vi.fn<DiffSyntaxRuntime["analyzeDiffSyntax"]>();
    return {
      analyze,
      provider: {
        provide: DIFF_SYNTAX_RUNTIME,
        useValue: async (): Promise<DiffSyntaxRuntime> => {
          const real = await import("@ui/pages/chat/components/chat-diff-highlight.runtime.ts");
          return {
            analyzeDiffSyntax: (...args) => {
              void analyze(...args);
              return real.analyzeDiffSyntax(...args);
            },
          };
        },
      },
    };
  }

  it("does not read the code of a closed file, and reads the same code once", async () => {
    const { analyze, provider } = countedSyntax();
    const patch = "@@ -1,3 +1,3 @@\n function greet() {\n-  return 1;\n+  return 2;\n }";
    let current = fileResult(patch, "example.ts");
    const { click, find, get, panel, settled } = mountPanel({ loader: async () => current }, [
      provider,
    ]);
    await waitFor(() => void get(".session-diff__code-toggle"));
    expect(analyze).toHaveBeenCalledTimes(1);
    click(".session-diff__file-toggle");
    current = fileResult(patch.replace("return 2", "return 3"), "example.ts");
    click(".session-diff__refresh");
    await settled();
    await vi.dynamicImportSettled();
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(find(".session-diff__file-body")).toBeNull();
    click(".session-diff__file-toggle");
    await waitFor(() => void get(".session-diff__code-toggle"));
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(panel.textContent).toContain("return 3;");
    click(".session-diff__code-toggle");
    click(".session-diff__file-toggle");
    click(".session-diff__refresh");
    await settled();
    await vi.dynamicImportSettled();
    click(".session-diff__file-toggle");
    await waitFor(() => void get(".session-diff__code-placeholder"));
    await vi.dynamicImportSettled();
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(panel.textContent).not.toContain("return 3;");
  });

  it("updates the counts of a file that is too large for a preview", async () => {
    const refreshed = Promise.withResolvers<SessionsDiffResult>();
    const large: SessionsDiffResult = {
      ...result("feature/test"),
      additions: 100001,
      files: [
        {
          path: "large.ts",
          status: "added",
          additions: 100001,
          deletions: 0,
          untracked: true,
          truncated: true,
        },
      ],
    };
    const { click, find, get, settled } = mountPanel({
      loader: vi
        .fn<Loader>()
        .mockResolvedValueOnce(large)
        .mockImplementationOnce(() => refreshed.promise),
    });
    await settled();
    const added = () => find(".session-diff__file .chat-diffstat__add")?.textContent;
    expect(added()).toBe("+100001");
    expect(find(".session-diff__badge")).not.toBeNull();
    const original = get(".session-diff__file-toggle");
    click(".session-diff__refresh");
    await waitFor(() => expect(get(".session-diff").getAttribute("aria-busy")).toBe("true"));
    expect(find("app-panel-loading-skeleton")).toBeNull();
    expect(find(".session-diff__file-toggle")).toBe(original);
    expect(added()).toBe("+100001");
    refreshed.resolve({
      ...large,
      additions: 100010,
      deletions: 2,
      files: [
        { path: "large.ts", status: "modified", additions: 100010, deletions: 2, truncated: true },
      ],
    });
    await settled();
    expect(added()).toBe("+100008");
    expect(find(".session-diff__file .chat-diffstat__mod")?.textContent).toBe("~2");
    expect(get(".session-diff__file").getAttribute("data-status")).toBe("modified");
    expect(find(".session-diff__badge")).toBeNull();
    expect(find(".session-diff__file-toggle")).toBe(original);
  });

  it("keeps folds in every layout until the code of the file changes", async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ split: true, wrap: false }));
    const patch = `@@ -1,5 +1,5 @@
 function greet() {
   if (true) {
-    return 2;
+    return 3;
   }
 }`;
    let current = fileResult(patch, "example.ts");
    const { all, choose, click, find, get, panel, settled } = mountPanel({
      loader: async () => current,
    });
    const shows = (text: string) => waitFor(() => expect(panel.textContent).toContain(text));
    const hides = (text: string) => waitFor(() => expect(panel.textContent).not.toContain(text));
    await waitFor(() => expect(all(".session-diff__code-toggle")).toHaveLength(2));
    expect(panel.textContent).toContain("return 3;");
    expect(find(".chat-diff__change--add")?.textContent).toBe("3");
    click('.session-diff__code-toggle[aria-label="Collapse code at line 2"]');
    await hides("return 3;");
    expect(get(".session-diff__code-placeholder").textContent).toContain("+1");
    await choose(".session-diff__toolbar-icon", "toggle-split");
    await waitFor(() => void get(".chat-diff"));
    expect(panel.textContent).not.toContain("return 2;");
    click(".session-diff__refresh");
    await settled();
    expect(panel.textContent).not.toContain("return 3;");
    await choose(".session-diff__file-menu", "expand-code");
    await shows("return 3;");
    await choose(".session-diff__file-menu", "collapse-functions");
    await hides("if (true)");
    click(".session-diff__code-placeholder");
    await shows("return 3;");
    await choose(".session-diff__file-menu", "collapse-code");
    current = fileResult(patch.replace("return 3", "return 4"), "example.ts");
    click(".session-diff__refresh");
    await shows("return 4;");
    expect(find(".session-diff__code-placeholder")).toBeNull();
    await waitFor(() => expect(all(".session-diff__code-toggle")).toHaveLength(2));
    await choose(".session-diff__file-menu", "collapse-functions");
    await hides("return 4;");
    await choose(".session-diff__file-menu", "expand-code");
    await shows("return 4;");
  });
});
