import type {
  SkillsLibraryListResult,
  SkillsLibraryReadResult,
  SkillsLibraryReceipt,
} from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { ConfirmDialogOptions } from "../../../core/dialogs/ui-dialogs";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { installDialogDom, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import {
  flush,
  installDialogs,
  waitForSettled as waitForState,
} from "../../agents/state/testing/page-root";
import { buttonIn, draw, findButton, textOf, type } from "../state/testing/draw";
import { SkillLibraryDialogs } from "./library-dialogs";
import { SkillLibraryEditor } from "./library-editor";
import { SkillLibraryImport } from "./library-import-dialog";
import { LibraryPinRead } from "./library-pin-read";
import { SkillLibrary } from "./library-section";
import type { SkillLibraryModel } from "./library-state";
import {
  binaryFile,
  fileWithReader,
  libraryEntry,
  libraryList,
  librarySkill,
  mountLibrary,
  openLibrarySkill,
  savedReceipt,
} from "./testing/library-fixture";

const confirm = vi.fn<(options: ConfirmDialogOptions) => Promise<boolean>>();
let dom: ReturnType<typeof installDialogDom>;

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
  confirm.mockReset().mockResolvedValue(false);
  installDialogs({ confirm });
});
afterEach(() => {
  vi.restoreAllMocks();
  dom.restore();
});

const waitForSettled = <T>(assertion: () => T) =>
  waitForState(async () => {
    await dom.completeFrames();
    return assertion();
  });

const row = (host: ParentNode) => host.querySelector<HTMLElement>(".skill-library-row");
const text = (host: ParentNode) =>
  host.querySelector<HTMLTextAreaElement>("textarea[name=library-content]");
const alerts = (host: ParentNode) => [...host.querySelectorAll("app-inline-alert[role=alert]")];

/** With the frame of the open dialog. */
async function shownDialog(host: ParentNode) {
  await waitForSettled(() => expect(host.querySelector(".skill-library-dialog")).not.toBeNull());
  return host.querySelector<HTMLElement>(".skill-library-dialog")!;
}
const drawLibrary = (library: SkillLibraryModel) => draw(SkillLibrary, { library });
const drawDialogs = (library: SkillLibraryModel) => draw(SkillLibraryDialogs, { library });

describe("the list", () => {
  it("shows the skills of the chosen view, and opens one", async () => {
    const { library, request } = mountLibrary({
      list: libraryList({
        entries: [
          libraryEntry(),
          libraryEntry({
            skillId: "team",
            slug: "team-skill",
            ownerProfileId: "bob",
            ownerLabel: "Bob",
            shared: true,
            enabled: false,
          }),
        ],
      }),
    });
    const { host } = drawLibrary(library);
    const slugs = () => [...host.querySelectorAll(".settings-row__title")].map(textOf);
    expect(slugs()).toEqual(["existing-skill"]);
    buttonIn(host, "All libraries").click();
    flush();
    expect(slugs()).toEqual(["existing-skill", "team-skill"]);
    expect(row(host)!.id).toBe(`skillSettings.library.${libraryEntry().skillId}`);
    const team = host.querySelector<HTMLElement>("[id='skillSettings.library.team']")!;
    expect(textOf(team)).toContain("Bob · Shared with team · aaaaaaaa");
    expect(textOf(team)).toContain("Disabled");
    library.setLocal({ query: "bob" });
    flush();
    expect(slugs()).toEqual(["team-skill"]);
    library.setLocal({ query: "nothing" });
    flush();
    expect(textOf(host.querySelector("app-settings-empty"))).not.toBe("");
    library.setLocal({ query: "" });
    flush();
    request.mockResolvedValueOnce(librarySkill());
    row(host)!.click();
    await shownDialog(host);
    expect(request).toHaveBeenCalledWith("skills.library.read", {
      skillId: libraryEntry().skillId,
    });
  });

  it("stays through a failed reading and the next one", async () => {
    const { library, next, request } = mountLibrary({ list: null });
    const { host } = drawLibrary(library);
    const answer = (description: string) =>
      libraryList({ entries: [libraryEntry({ description })] });
    const first = next<SkillsLibraryListResult>();
    const opening = library.load();
    flush();
    expect(row(host)).toBeNull();
    expect(host.querySelector("app-settings-skeleton")).not.toBeNull();
    library.create();
    expect(library.state.draft).toBeNull();
    first.resolve(answer("Initial skill"));
    await opening;
    flush();
    expect(textOf(row(host))).toContain("Initial skill");
    const retained = row(host);
    const refresh = () => buttonIn(host, "Refresh");

    const failure = next<SkillsLibraryListResult>();
    refresh().click();
    flush();
    expect(retained!.getAttribute("aria-disabled")).toBe("true");
    retained!.click();
    expect(request).toHaveBeenCalledTimes(2);
    failure.reject(new Error("Library unavailable"));
    await waitForSettled(() => {
      expect(retained!.getAttribute("aria-disabled")).toBeNull();
      expect(alerts(host).map(textOf)).toEqual(["Library unavailable"]);
    });
    expect(row(host)).toBe(retained);

    request.mockResolvedValueOnce(answer("Updated skill"));
    refresh().click();
    await waitForSettled(() => expect(textOf(row(host))).toContain("Updated skill"));
    expect(row(host)).toBe(retained);
    expect(alerts(host)).toHaveLength(0);
  });

  it("offers no import while uploads are off, and says who may add skills", () => {
    const { library, uploadsEnabled } = mountLibrary({
      list: libraryList({ profileId: null, defaultTarget: "unavailable" }),
    });
    uploadsEnabled.set(false);
    const { host } = drawLibrary(library);
    expect(findButton(host, "Import skill")).toBeUndefined();
    expect(buttonIn(host, "Create skill").disabled).toBe(true);
    expect(host.querySelector(".skill-library__hint")).not.toBeNull();
  });
});

describe("the editor", () => {
  it.each([
    { action: "disable", outcome: "error" },
    { action: "share", outcome: "success" },
  ] as const)("keeps the editor and the row through a $action with $outcome", async (test) => {
    const { action, outcome } = test;
    const { library, next, read, request } = await openLibrarySkill();
    library.edit((state) => (state.list = libraryList({ entries: [read.entry] })));
    const mutation = next<SkillsLibraryReceipt>();
    const reload = next<SkillsLibraryListResult>();
    const { host } = drawLibrary(library);
    const dialog = await shownDialog(host);
    const listed = row(host)!;
    const [before, after] =
      action === "disable" ? ["Disable", "Enable"] : ["Share with team", "Make private"];
    const [now, then] =
      action === "disable" ? ["Enabled", "Disabled"] : ["Private", "Shared with team"];
    const button = buttonIn(dialog, before);
    button.click();
    flush();
    expect(buttonIn(dialog, after)).toBe(button);
    expect(request).toHaveBeenNthCalledWith(2, "skills.library.mutate", {
      action,
      skillId: read.entry.skillId,
      expectedRevision: read.entry.revision,
    });
    expect(buttonIn(dialog, after).disabled).toBe(true);
    expect(textOf(listed)).toContain(then);
    expect(openModals()).toHaveLength(1);
    if (outcome === "error") {
      mutation.reject(new Error("Synthetic rejected library update"));
      await waitForSettled(() => {
        expect(buttonIn(dialog, before).disabled).toBe(false);
        expect(textOf(listed)).toContain(now);
        expect(alerts(dialog).map(textOf)).toEqual(["Synthetic rejected library update"]);
      });
      expect(alerts(host)).toHaveLength(1);
    } else {
      const receipt = savedReceipt(read, { shared: true });
      mutation.resolve(receipt);
      await waitForSettled(() => expect(request).toHaveBeenCalledTimes(3));
      expect(buttonIn(dialog, after).disabled).toBe(true);
      reload.resolve(libraryList({ entries: [receipt.entry] }));
      await waitForSettled(() => expect(buttonIn(dialog, after).disabled).toBe(false));
    }
    expect(host.querySelector(".skill-library-dialog")).toBe(dialog);
    expect(row(host)).toBe(listed);
  });

  it("asks about a removal before anything looks busy", async () => {
    const { library, request } = await openLibrarySkill();
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    const remove = buttonIn(dialog, "Remove skill");
    remove.click();
    flush();
    expect(confirm).toHaveBeenCalledOnce();
    expect(remove.disabled).toBe(false);
    expect(library.state.busy).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("keeps the text through a failed reading, locked while it reads", async () => {
    const { library, next, request } = mountLibrary();
    const { host } = drawDialogs(library);
    const first = next<SkillsLibraryReadResult>();
    const opening = library.open("one");
    flush();
    expect(host.querySelector(".skill-library-dialog")).toBeNull();
    first.resolve({ ...librarySkill(), content: "Initial skill" });
    await opening;
    await shownDialog(host);
    const retained = text(host)!;
    expect(retained.value).toBe("Initial skill");
    const failure = next<SkillsLibraryReadResult>();
    const reading = library.open("two");
    flush();
    expect(retained.readOnly).toBe(true);
    failure.reject(new Error("Library unavailable"));
    await reading;
    flush();
    expect(retained.readOnly).toBe(false);
    expect(alerts(host).map(textOf)).toEqual(["Library unavailable"]);
    expect(openModals()).toHaveLength(1);
    request.mockResolvedValueOnce({ ...librarySkill(), content: "Updated skill" });
    await library.open("two");
    flush();
    expect(text(host)).toBe(retained);
    expect(retained.value).toBe("Updated skill");
    expect(alerts(host)).toHaveLength(0);
  });

  it("adds, removes and brings back files", async () => {
    const { library } = await openLibrarySkill([binaryFile]);
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    const path = dialog.querySelector<HTMLInputElement>("[name=library-file-path]")!;
    const add = buttonIn(dialog, "Add file");
    expect(add.disabled).toBe(true);
    type(path, "SKILL.md");
    add.click();
    flush();
    expect(alerts(dialog)).toHaveLength(1);
    type(path, "notes.txt");
    add.click();
    flush();
    expect(library.state.draft).toMatchObject({ selectedFile: "notes.txt" });
    expect(path.value).toBe("");
    type(text(host)!, "Notes");
    expect(library.state.draft?.files.at(-1)).toMatchObject({
      path: "notes.txt",
      content: "Notes",
    });
    dialog.querySelector<HTMLElement>("[data-action=delete-file]")!.click();
    flush();
    expect(library.state.draft?.files).toHaveLength(2);
    expect(text(host)!.value).toBe("# Existing skill");
    dialog.querySelector<HTMLElement>("[data-action=undo-delete-file]")!.click();
    flush();
    expect(text(host)!.value).toBe("Notes");
    library.editDraft((draft) => (draft.selectedFile = binaryFile.path));
    flush();
    expect(text(host)).toBeNull();
  });

  it("saves with the button and with the keyboard, and only what has changed", async () => {
    const { library, request, read } = await openLibrarySkill();
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    const form = dialog as HTMLFormElement;
    const submit = vi.spyOn(form, "requestSubmit").mockImplementation(() => {
      form.dispatchEvent(new Event("submit", { cancelable: true }));
    });
    const save = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(save.disabled).toBe(true);
    type(text(host)!, "# Changed");
    expect(save.disabled).toBe(false);
    expect(buttonIn(dialog, "Disable").disabled).toBe(true);
    request
      .mockResolvedValueOnce(savedReceipt(read))
      .mockResolvedValueOnce(libraryList({ entries: [read.entry] }));
    text(host)!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", metaKey: true, bubbles: true }),
    );
    expect(submit).toHaveBeenCalledOnce();
    await waitForSettled(() =>
      expect(textOf(dialog.querySelector("app-inline-alert[role=status]"))).toContain(
        "Use in a new session.",
      ),
    );
    expect(save.disabled).toBe(true);
    expect(library.isDirty()).toBe(false);
  });

  it("asks before Escape and the close button drop changes", async () => {
    const { library } = await openLibrarySkill();
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    type(text(host)!, "# Changed");
    dialog.querySelector<HTMLElement>(".oc-dialog__close")!.click();
    await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
    expect(library.state.draft).not.toBeNull();
    confirm.mockResolvedValue(true);
    dialog.querySelector<HTMLElement>(".oc-dialog__close")!.click();
    await waitForSettled(() => expect(host.querySelector(".skill-library-dialog")).toBeNull());
  });

  it("only shows a skill of someone else", async () => {
    const { library, request } = mountLibrary();
    const read = librarySkill();
    request.mockResolvedValueOnce({ ...read, entry: { ...read.entry, canEdit: false } });
    await library.open("theirs");
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    expect(text(host)!.readOnly).toBe(true);
    expect(dialog.querySelector("[name=library-slug]")).toHaveProperty("disabled", true);
    expect(dialog.querySelector("button[type=submit]")).toBeNull();
    expect(textOf(dialog.querySelector("[role=status]"))).not.toBe("");
  });
});

describe("the import", () => {
  it.each(["files", "clawhub"])("stays locked until %s are there", async (kind) => {
    const { library, next } = mountLibrary();
    library.setImportOpen(true);
    library.edit((state) => {
      state.importSlug = "imported-skill";
      state.importSource = kind === "clawhub" ? { slug: "@fixture/calendar" } : null;
    });
    const { host } = drawLibrary(library);
    const dialog = await shownDialog(host);
    const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
    const reading = Promise.withResolvers<ArrayBuffer>();
    const imported = kind === "clawhub" ? next<SkillsLibraryReceipt>() : null;
    const reload = kind === "clawhub" ? next<SkillsLibraryListResult>() : null;
    const operation = imported
      ? library.importClawHub("imported-skill", "@fixture/calendar")
      : library.importFiles([fileWithReader("SKILL.md", () => reading.promise)]);
    flush();
    expect(submit.getAttribute("aria-busy")).toBe("true");
    expect(textOf(submit)).toContain("Importing");
    dialog.dispatchEvent(new Event("submit", { cancelable: true }));
    if (imported) {
      const receipt = savedReceipt(librarySkill());
      imported.resolve(receipt);
      await waitForSettled(() => expect(library.state.loading).toBe(true));
      expect(buttonIn(host, "Create skill").disabled).toBe(true);
      reload!.resolve(libraryList({ entries: [receipt.entry] }));
      await operation;
      flush();
      expect(textOf(row(host))).toContain("existing-skill");
    } else {
      reading.resolve(new TextEncoder().encode("# Imported skill").buffer);
      await operation;
      await waitForSettled(() => expect(text(host)?.value).toBe("# Imported skill"));
    }
    expect(host.querySelector("[name=library-import-slug]")).toBeNull();
  });

  it("waits for the connection without losing the selection", async () => {
    const { library, phase } = mountLibrary();
    library.setImportOpen(true);
    library.edit((state) => (state.importSelection = [new File(["# Skill"], "SKILL.md")]));
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    const submit = dialog.querySelector<HTMLButtonElement>("button[type=submit]")!;
    expect(submit.disabled).toBe(false);
    phase("reconnecting");
    expect(submit.disabled).toBe(true);
    expect(library.state.importSelection).toHaveLength(1);
    buttonIn(dialog, "Clear").click();
    flush();
    expect(library.state.importSelection).toHaveLength(0);
  });

  it("has no file pickers while uploads are off", async () => {
    const { library, uploadsEnabled } = mountLibrary();
    uploadsEnabled.set(false);
    library.setImportOpen(true);
    const { host } = drawDialogs(library);
    const dialog = await shownDialog(host);
    expect(dialog.querySelector("input[type=file]")).toBeNull();
    expect(textOf(dialog.querySelector("[role=status]"))).not.toBe("");
  });
});

it("shows a revision that a session uses, to read only", async () => {
  const read: SkillsLibraryReadResult = {
    ...librarySkill([{ path: "notes.txt", content: "Pinned notes", encoding: "utf8" }, binaryFile]),
    content: "# Pinned skill",
  };
  const { host, ref } = draw(LibraryPinRead, { read });
  const closed = vi.fn();
  ref.instance.closed.subscribe(closed);
  const source = () => host.querySelector("textarea");
  await waitForSettled(() => expect(source()?.value).toBe("# Pinned skill"));
  expect(source()!.readOnly).toBe(true);
  const select = host.querySelector("cds-select")!;
  const choose = (value: string) => {
    select.dispatchEvent(
      new CustomEvent("cds-select-selected", { detail: { value }, bubbles: true, composed: true }),
    );
    flush();
  };
  choose("notes.txt");
  expect(ref.instance.file()).toBe("notes.txt");
  expect(host.querySelector("cds-select")).toBe(select);
  expect(source()!.value).toBe("Pinned notes");
  choose(binaryFile.path);
  expect(source()).toBeNull();
  expect(textOf(host)).toContain("Binary attachment retained with this revision.");
  host.querySelector<HTMLElement>(".oc-dialog__close")!.click();
  expect(closed).toHaveBeenCalledOnce();
});

describe("the code of a dialog that does not load", () => {
  async function failed(error: Error) {
    const { library } = mountLibrary();
    library.setImportOpen(true);
    const load = vi
      .fn<() => Promise<typeof SkillLibraryImport>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValue(SkillLibraryImport);
    const editor = lazyComponent(() => Promise.resolve(SkillLibraryEditor));
    const view = draw(SkillLibraryDialogs, {
      library,
      dialogs: { editor, import: lazyComponent(load) },
    });
    await waitForSettled(() => expect(findButton(view.host, "Retry")).toBeDefined());
    return { ...view, library, load, retry: () => buttonIn(view.host, "Retry").click() };
  }

  it("is asked for again without a new page", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal("fetch", fetch);
    onTestFinished(() => void vi.unstubAllGlobals());
    const { host, load, retry } = await failed(new Error("Temporary skill dialog failure"));
    retry();
    const dialog = await shownDialog(host);
    expect(dialog.querySelector("[name=library-import-slug]")).not.toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(["stays", "closes", "leaves"] as const)(
    "needs a new page after an update, unless the user %s in between",
    async (choice) => {
      const document = Promise.withResolvers<Response>();
      const probe = vi.fn<typeof fetch>(() => document.promise);
      vi.stubGlobal("fetch", probe);
      // Written down right before the page reloads.
      const setItem = vi.fn();
      vi.stubGlobal("sessionStorage", { getItem: () => null, setItem });
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      onTestFinished(() => void vi.unstubAllGlobals());
      const { host, library, load, ref, retry } = await failed(
        new TypeError("Failed to fetch dynamically imported module"),
      );
      retry();
      expect(probe).toHaveBeenCalledOnce();
      if (choice === "closes") {
        library.edit((state) => (state.busy = true));
        buttonIn(host, "Close").click();
        flush();
        expect(library.local().importOpen).toBe(true);
        library.edit((state) => (state.busy = false));
        buttonIn(host, "Close").click();
        await waitForSettled(() => expect(findButton(host, "Retry")).toBeUndefined());
      } else if (choice === "leaves") {
        ref.destroy();
      }
      document.resolve(new Response(null, { status: 200 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(setItem).toHaveBeenCalledTimes(choice === "stays" ? 1 : 0);
      expect(load).toHaveBeenCalledOnce();
    },
  );
});
