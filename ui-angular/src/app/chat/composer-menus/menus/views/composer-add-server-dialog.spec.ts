import { Component, signal } from "@angular/core";
import { By } from "@angular/platform-browser";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import type { AddMcpServerDialog } from "../../../../pages/chat/composer-state/capability/add-mcp-server";
import { renderPage } from "../../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { McpServerDialog } from "../../../../pages/config/mcp/mcp-server-dialog";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { SettingsSegmented } from "../../../../shared/settings-kit/settings-segmented";
import { ComposerAddServerDialog } from "./composer-add-server-dialog";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

const viewOf = (patch: Partial<AddMcpServerDialog> = {}): AddMcpServerDialog => ({
  open: true,
  busy: false,
  scope: "session",
  error: null,
  scopeBlockedReason: null,
  submitBlockedReason: null,
  onCancel: vi.fn(),
  onScopeChange: vi.fn(),
  onSubmit: vi.fn(),
  ...patch,
});

@Component({
  imports: [ComposerAddServerDialog],
  template: `<app-composer-add-server-dialog [view]="view()" />`,
})
class Host {
  readonly view = signal(viewOf());
}

it("asks where the server is on, and passes the answers to the owner of the dialog", async () => {
  onTestFinished(installDialogPolyfill());
  const page = await renderPage(Host);
  onTestFinished(() => page.fixture.destroy());
  const dialog: McpServerDialog = page.fixture.debugElement.query(
    By.directive(McpServerDialog),
  ).componentInstance;
  const scope: SettingsSegmented<"session" | "everywhere"> = page.fixture.debugElement
    .query(By.directive(ComposerAddServerDialog))
    .query(By.css(".scope app-settings-segmented")).componentInstance;
  const view = page.host.view();
  expect(scope.options().map(({ value }) => value)).toEqual(["session", "everywhere"]);
  scope.value.set("everywhere");
  expect(view.onScopeChange).toHaveBeenCalledExactlyOnceWith("everywhere");
  const form = { name: "docs", transport: "sse" as const, target: "https://example.com" };
  dialog.add.emit(form);
  expect(view.onSubmit).toHaveBeenCalledExactlyOnceWith(form);
  dialog.dismissed.emit();
  expect(view.onCancel).toHaveBeenCalledOnce();

  page.host.view.set(
    viewOf({
      busy: true,
      scope: "everywhere",
      error: "Name is taken",
      scopeBlockedReason: "Saving",
      submitBlockedReason: "Offline",
    }),
  );
  await page.settle();
  expect(scope.disabled()).toBe(true);
  expect(dialog.busy()).toBe(true);
  expect(dialog.error()).toBe("Name is taken");
  expect(dialog.blockedReason()).toBe("Offline");
  const hint = page.root.ownerDocument.querySelector(".scope .hint")!;
  expect(getComputedStyle(hint).visibility).toBe("hidden");
});
