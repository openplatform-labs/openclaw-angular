import { Component, signal } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import type { ChatComposerCapabilityDialogs } from "../../../../pages/chat/composer-state/capability/chat-composer-capability-host";
import { LibraryPinRead } from "../../../../pages/skills/library/library-pin-read";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { renderPage } from "../../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { ChatComposerCapabilityDialogsView } from "./chat-composer-capability-dialogs";
import { ComposerAddServerDialog } from "./composer-add-server-dialog";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({
  imports: [ChatComposerCapabilityDialogsView],
  template: `<app-chat-composer-capability-dialogs [dialogs]="dialogs()" />`,
})
class Host {
  readonly dialogs = signal<ChatComposerCapabilityDialogs | null>(null);
}

const addServer = (open: boolean): ChatComposerCapabilityDialogs["addServer"] => ({
  open,
  busy: false,
  scope: "session",
  error: null,
  scopeBlockedReason: null,
  submitBlockedReason: null,
  onCancel: vi.fn(),
  onScopeChange: vi.fn(),
  onSubmit: vi.fn(),
});

it("shows the dialog that the plus menu opened, and none otherwise", async () => {
  onTestFinished(installDialogPolyfill());
  TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Playthrough });
  const page = await renderPage(Host);
  onTestFinished(() => page.fixture.destroy());
  const find = <T>(type: new (...args: never[]) => T): T | undefined =>
    page.fixture.debugElement.query(By.directive(type))?.componentInstance;
  expect(page.root.querySelector("openclaw-modal-dialog")).toBeNull();

  page.host.dialogs.set({ addServer: addServer(true), library: null });
  await vi.waitFor(() => expect(find(ComposerAddServerDialog)).toBeDefined());
  expect(find(LibraryPinRead)).toBeUndefined();

  const library = {
    read: {
      entry: {
        skillId: "release",
        slug: "release-notes",
        name: "Release notes",
        description: "Drafts the notes",
        revision: "0123456789",
        ownerProfileId: "ada",
        ownerLabel: "Ada",
        authorProfileId: "ada",
        shared: true,
        enabled: true,
        removed: false,
        createdAt: 0,
        updatedAt: 0,
        canEdit: false,
      },
      revisions: [],
      content: "# Release notes",
      files: [{ path: "notes.md", content: "Notes", encoding: "utf8" as const }],
    },
    file: "notes.md",
    onFile: vi.fn(),
    onClose: vi.fn(),
  };
  page.host.dialogs.set({ addServer: addServer(false), library });
  await vi.waitFor(() => expect(find(LibraryPinRead)).toBeDefined());
  expect(find(ComposerAddServerDialog)).toBeUndefined();
  const read = find(LibraryPinRead)!;
  expect(read.file()).toBe("notes.md");
  read.file.set("SKILL.md");
  expect(library.onFile).toHaveBeenCalledExactlyOnceWith("SKILL.md");
  read.closed.emit();
  expect(library.onClose).toHaveBeenCalledOnce();
  page.host.dialogs.set(null);
  await page.settle();
  expect(page.root.querySelector("openclaw-modal-dialog")).toBeNull();
});
