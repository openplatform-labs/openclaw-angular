import { inputBinding, outputBinding, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { t } from "@ui/i18n/index.ts";
import { notifyStoredChatOutboxChanges } from "@ui/lib/chat/outbox-store.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import {
  CHAT_OUTBOX_RECOVERY_STORES,
  type ChatOutboxRecoveryStores,
  type RecoveryHost,
} from "./chat-outbox-recovery";
import { PaneOutboxRecovery } from "./chat-outbox-recovery-view";
import { memoryStorage } from "./testing/chat-send-host";
import { recoveryHost, recoveryStores, savedDraft } from "./testing/outbox-recovery-fixture";

const confirm = vi.fn<DialogService["confirm"]>();

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  confirm.mockReset().mockResolvedValue(true);
  return () => vi.unstubAllGlobals();
});

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) {
    await vi.dynamicImportSettled();
    await fixture.whenStable();
  }
}

async function render(host: RecoveryHost, stores: ChatOutboxRecoveryStores) {
  TestBed.configureTestingModule({
    providers: [
      { provide: DialogService, useValue: { confirm } },
      { provide: CHAT_OUTBOX_RECOVERY_STORES, useValue: stores },
    ],
  });
  const state = signal(host);
  const restored = vi.fn();
  const fixture = TestBed.createComponent(PaneOutboxRecovery, {
    bindings: [
      inputBinding("state", state),
      inputBinding("identity", () => "owner"),
      outputBinding("restored", restored),
    ],
  });
  await settle(fixture);
  const element: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    element,
    restored,
    rows: () => [...element.querySelectorAll<HTMLElement>(".chat-outbox-recovery-row")],
    text: (row: HTMLElement, part: string) =>
      row.querySelector(`.chat-outbox-recovery__${part}`)?.textContent?.trim(),
    buttons: () => [...element.querySelectorAll<HTMLButtonElement>("button")],
    alert: () => element.querySelector("[role='alert']")?.textContent?.trim(),
  };
}

describe("saved input that lost its conversation", () => {
  it("takes no place while there is nothing to recover", async () => {
    const view = await render(recoveryHost(), recoveryStores([]));
    expect(view.element.childElementCount).toBe(0);
    expect(view.element.textContent).toBe("");
  });

  it("shows what was saved, with both actions named", async () => {
    const view = await render(
      recoveryHost(),
      recoveryStores([savedDraft("Ask about the release"), savedDraft("Second draft")]),
    );
    const [first] = view.rows();
    expect(view.rows()).toHaveLength(2);
    expect(view.text(first!, "kind")).toBe(t("chat.outboxRecoveryDraft"));
    expect(view.text(first!, "preview")).toBe("Ask about the release");
    expect(first!.title).not.toBe("");
    expect(view.buttons().map((button) => button.textContent?.trim())).toEqual([
      t("chat.outboxRecoveryRestore"),
      t("chat.outboxRecoveryDelete"),
      t("chat.outboxRecoveryRestore"),
      t("chat.outboxRecoveryDelete"),
    ]);
    expect(view.alert()).toBeUndefined();
  });

  it("names a storage error in an alert", async () => {
    const view = await render(recoveryHost(), recoveryStores(undefined));
    expect(view.alert()).toBe(t("chat.outboxRecoveryStorageFailed"));
    expect(view.rows()).toEqual([]);
  });

  it("keeps the rows when they are read again", async () => {
    const view = await render(recoveryHost(), recoveryStores([savedDraft("Ask again")]));
    const [row] = view.rows();
    notifyStoredChatOutboxChanges();
    await settle(view.fixture);
    expect(view.rows()[0]).toBe(row);
  });

  it("lets one review run at a time and deletes only after the confirmation", async () => {
    let answer: ((confirmed: boolean) => void) | undefined;
    confirm.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const discardDurableComposerRecovery = vi.fn(async () => ({ status: "discarded" as const }));
    const view = await render(
      recoveryHost(),
      recoveryStores([savedDraft("Drop this")], { discardDurableComposerRecovery }),
    );
    const [, discard] = view.buttons();
    discard!.click();
    await settle(view.fixture);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(view.buttons().every((button) => button.disabled)).toBe(true);
    answer!(false);
    await settle(view.fixture);
    expect(view.buttons().some((button) => button.disabled)).toBe(false);
    expect(discardDurableComposerRecovery).not.toHaveBeenCalled();
    discard!.click();
    await settle(view.fixture);
    expect(discardDurableComposerRecovery).toHaveBeenCalledTimes(1);
    expect(view.restored).not.toHaveBeenCalled();
  });

  it("cannot restore without an account", async () => {
    const view = await render(
      recoveryHost({ selectedChatSessionIncognito: true }),
      recoveryStores([savedDraft("Not here")]),
    );
    expect(view.rows()).toEqual([]);
  });
});
