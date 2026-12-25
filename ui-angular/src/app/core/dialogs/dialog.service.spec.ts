import {
  Component,
  DestroyRef,
  EnvironmentInjector,
  createEnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ConfirmDialogRef,
  CustomDialogRef,
  InputDialogRef,
  type AnyDialogRef,
  type ConfirmDialogOptions,
  type DialogGateway,
} from "./dialog-ref";
import { DialogService } from "./dialog.service";
import { provideUiDialogs, showConfirmDialog, showInputDialog } from "./ui-dialogs";

@Component({ template: "" })
class Content {}

const prompt = { title: "Continue?", message: "Continue?", confirmLabel: "Confirm" };
const required = { title: "New group", label: "New group name", requireValue: true } as const;

let dialogs: DialogService;

function top<R extends AnyDialogRef>(type: abstract new (...args: never[]) => R): R {
  const active = dialogs.active();
  if (!(active instanceof type)) {
    throw new Error(`Expected an open ${type.name}`);
  }
  return active;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function childInjector() {
  return createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
}

beforeEach(() => {
  dialogs = TestBed.inject(DialogService);
});
afterEach(() => document.body.replaceChildren());

describe("confirm", () => {
  it("exposes the copy and resolves the selected action", async () => {
    const result = dialogs.confirm({ ...prompt, details: "thread-1", danger: true });
    const dialog = top(ConfirmDialogRef);
    expect(dialog).toMatchObject({ title: "Continue?", details: "thread-1", danger: true });
    expect(dialog.cancelLabel()).toBe("Cancel");
    dialog.confirm();
    expect(dialogs.dialogs()).toEqual([]);
    await expect(result).resolves.toBe(true);
  });

  it("requires an acknowledgement even when an old skip preference is set", async () => {
    const remember = vi.fn();
    const result = dialogs.confirm({
      ...prompt,
      requiredAcknowledgement: "Cleanup is complete",
      skipPreference: { skipped: true, remember },
    });
    const dialog = top(ConfirmDialogRef);
    expect(dialog.skipLabel).toBeUndefined();
    expect(dialog.canConfirm()).toBe(false);
    dialog.setAcknowledged(true);
    expect(dialog.canConfirm()).toBe(true);
    dialog.setAcknowledged(false);
    expect(dialog.canConfirm()).toBe(false);
    dialog.confirm();
    expect(dialog.settled()).toBe(false);
    dialog.cancel();
    await expect(result).resolves.toBe(false);
    expect(remember).not.toHaveBeenCalled();
  });

  it.each([
    { action: "cancel", skipped: false, result: false, remembered: 0 },
    { action: "confirm", skipped: false, result: true, remembered: 1 },
    { action: "confirm", skipped: true, result: true, remembered: 0 },
  ] as const)("remembers only a confirmed opt-out ($action, skipped=$skipped)", async (row) => {
    const remember = vi.fn();
    const result = dialogs.confirm({
      ...prompt,
      skipPreference: { skipped: row.skipped, remember },
    });
    if (row.skipped) {
      expect(dialogs.dialogs()).toEqual([]);
    } else {
      const dialog = top(ConfirmDialogRef);
      expect(dialog.skipLabel?.()).toBe("Don't ask me again");
      dialog.setSkipRequested(true);
      dialog[row.action]();
    }
    await expect(result).resolves.toBe(row.result);
    expect(remember).toHaveBeenCalledTimes(row.remembered);
  });

  it("asks when a skipped confirmation is no longer allowed", async () => {
    const result = dialogs.confirm({
      ...prompt,
      canConfirm: () => false,
      skipPreference: { skipped: true, remember: vi.fn() },
    });
    top(ConfirmDialogRef).cancel();
    await expect(result).resolves.toBe(false);
  });

  it.each(["confirm", "alternative"] as const)(
    "gates choices by acknowledgement and live authority: %s",
    async (choice) => {
      let allowed = true;
      const result = dialogs.choice({
        ...prompt,
        alternativeLabel: "Only this session",
        requiredAcknowledgement: "I understand",
        canConfirm: () => allowed,
      });
      const dialog = top(ConfirmDialogRef);
      const act = () => (choice === "confirm" ? dialog.confirm() : dialog.chooseAlternative());
      act();
      expect(dialog.settled()).toBe(false);
      dialog.setAcknowledged(true);
      allowed = false;
      act();
      expect(dialog.settled()).toBe(false);
      allowed = true;
      act();
      await expect(result).resolves.toBe(choice);
    },
  );

  it.each(["abort", "dismiss"])("refuses to stack, then cancels on %s", async (action) => {
    const controller = new AbortController();
    const first = dialogs.choice({
      ...prompt,
      alternativeLabel: "Other",
      signal: controller.signal,
    });
    await expect(dialogs.confirm(prompt)).resolves.toBe(false);
    await expect(dialogs.choice({ ...prompt, alternativeLabel: "Other" })).resolves.toBeNull();
    expect(dialogs.dialogs()).toHaveLength(1);
    if (action === "abort") {
      controller.abort();
    } else {
      top(ConfirmDialogRef).cancel();
    }
    await expect(first).resolves.toBeNull();
    expect(dialogs.active()).toBeNull();
  });
});

describe("ownership", () => {
  it("never opens for a retired owner", async () => {
    const owner = childInjector();
    const destroyRef = owner.get(DestroyRef);
    owner.destroy();
    await expect(dialogs.confirm({ ...prompt, signal: AbortSignal.abort() })).resolves.toBe(false);
    await expect(dialogs.input({ title: "Name", destroyRef })).resolves.toBeNull();
    expect(dialogs.dialogs()).toEqual([]);
  });

  it("cancels when the owner is destroyed and releases it otherwise", async () => {
    const owner = childInjector();
    const destroyRef = owner.get(DestroyRef);
    const kept = dialogs.input({ title: "Name", destroyRef });
    top(InputDialogRef).setValue("Ada");
    void top(InputDialogRef).submit();
    await expect(kept).resolves.toBe("Ada");
    const cancelled = dialogs.confirm({ ...prompt, destroyRef });
    owner.destroy();
    await expect(cancelled).resolves.toBe(false);
  });

  it("cancels open and waiting dialogs with the service", async () => {
    const options: ConfirmDialogOptions = { ...prompt, whenBusy: "queue" };
    const results = [dialogs.confirm(options), dialogs.confirm(options)];
    TestBed.resetTestingModule();
    await expect(Promise.all(results)).resolves.toEqual([false, false]);
    expect(dialogs.dialogs()).toEqual([]);
    await expect(dialogs.confirm(prompt)).resolves.toBe(false);
  });
});

describe("queue", () => {
  it("opens waiting prompts in order, without the withdrawn ones", async () => {
    const controller = new AbortController();
    const trigger = document.body.appendChild(document.createElement("button"));
    trigger.focus();
    const first = dialogs.confirm({ ...prompt, title: "First" });
    const inside = document.body.appendChild(document.createElement("button"));
    inside.focus();
    const second = dialogs.confirm({
      ...prompt,
      title: "Second",
      whenBusy: "queue",
      signal: controller.signal,
    });
    const third = dialogs.confirm({ ...prompt, title: "Third", whenBusy: "queue" });
    expect(dialogs.waitingCount()).toBe(2);
    controller.abort();
    await expect(second).resolves.toBe(false);
    expect(top(ConfirmDialogRef).title).toBe("First");
    top(ConfirmDialogRef).confirm();
    await expect(first).resolves.toBe(true);
    expect(dialogs.waitingCount()).toBe(0);
    expect(top(ConfirmDialogRef)).toMatchObject({ title: "Third", returnFocus: trigger });
    top(ConfirmDialogRef).cancel();
    await expect(third).resolves.toBe(false);
  });
});

describe("input", () => {
  it("stacks over a confirmation but not over another input", async () => {
    void dialogs.confirm(prompt);
    const first = dialogs.input({ title: "First" });
    await expect(dialogs.input({ title: "Second" })).resolves.toBeNull();
    expect(dialogs.dialogs().map((dialog) => dialog.kind)).toEqual(["confirm", "input"]);
    top(InputDialogRef).cancel();
    await expect(first).resolves.toBeNull();
    top(ConfirmDialogRef).cancel();
  });

  it("names an unlabelled field after the title", () => {
    void dialogs.input({ title: "Rename" });
    expect(top(InputDialogRef)).toMatchObject({ label: "Rename", labelVisible: false });
    expect(top(InputDialogRef).submitLabel()).toBe("Save");
  });

  it("follows the gateway, and an explicitly admitted offline submit", async () => {
    let phase: DialogGateway["snapshot"]["phase"] = "stopped";
    const listeners = new Set<() => void>();
    const gateway: DialogGateway = {
      get snapshot() {
        return { phase };
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const move = (next: typeof phase) => {
      phase = next;
      listeners.forEach((listener) => listener());
    };
    const submit = vi.fn().mockResolvedValue(null);
    const closed = dialogs.input({
      title: "Rename",
      defaultValue: "Notes",
      gateway,
      canSubmit: () => phase !== "stopped",
      submit,
    });
    const dialog = top(InputDialogRef);
    expect(dialog.canSubmit()).toBe(false);
    await dialog.submit();
    expect(submit).not.toHaveBeenCalled();
    move("offline");
    expect(dialog.canSubmit()).toBe(true);
    await dialog.submit();
    await expect(closed).resolves.toBe("Notes");
    expect(listeners.size).toBe(0);

    void dialogs.input({ title: "Rename", gateway });
    expect(top(InputDialogRef).canSubmit()).toBe(false);
    move("connected");
    expect(top(InputDialogRef).canSubmit()).toBe(true);
  });

  it.each([undefined, "Research"])(
    "blocks blank or unchanged values (initial=%s), then trims",
    async (initial) => {
      const submit = vi.fn().mockResolvedValue(null);
      const closed = dialogs.input({
        ...required,
        defaultValue: initial,
        requireChange: initial !== undefined,
        submit,
      });
      const dialog = top(InputDialogRef);
      dialog.setValue(`  ${initial ?? ""}  `);
      expect(dialog.canSubmit()).toBe(false);
      await dialog.submit();
      expect(submit).not.toHaveBeenCalled();
      dialog.setValue("  Client work  ");
      expect(dialog.value()).toBe("  Client work  ");
      await dialog.submit();
      await expect(closed).resolves.toBe("Client work");
      expect(submit).toHaveBeenCalledExactlyOnceWith("Client work");
    },
  );

  it("submits once and refuses dismissal while saving", async () => {
    const pending = deferred<string | null>();
    const submit = vi.fn(() => pending.promise);
    const closed = dialogs.input({ ...required, submit });
    const dialog = top(InputDialogRef);
    dialog.setValue("Client work");
    void dialog.submit();
    void dialog.submit();
    expect(submit).toHaveBeenCalledOnce();
    expect(dialog.saving()).toBe(true);
    expect(dialog.canSubmit()).toBe(false);
    expect(dialog.cancel()).toBe(false);
    expect(dialogs.active()).toBe(dialog);
    pending.resolve(null);
    await expect(closed).resolves.toBe("Client work");
  });

  it("keeps the successor untouched when an aborted submission fails late", async () => {
    const controller = new AbortController();
    const pending = deferred<string | null>();
    const closed = dialogs.input({
      ...required,
      signal: controller.signal,
      submit: () => pending.promise,
    });
    const retired = top(InputDialogRef);
    retired.setValue("Client work");
    const submission = retired.submit();
    controller.abort();
    await expect(closed).resolves.toBeNull();
    const next = dialogs.input({ title: "Next" });
    const successor = top(InputDialogRef);
    successor.setValue("Still editable");
    pending.reject(new Error("retired operation failed"));
    await submission;
    expect(retired.error()).toBeNull();
    expect(successor.error()).toBeNull();
    await successor.submit();
    await expect(next).resolves.toBe("Still editable");
  });

  it.each(["synchronous", "asynchronous", "validation"])(
    "recovers from a %s failure without discarding the input",
    async (mode) => {
      const retry = deferred<string | null>();
      const submit = vi
        .fn(() => retry.promise)
        .mockImplementationOnce(() => {
          const error = new Error("gateway exploded");
          if (mode === "synchronous") {
            throw error;
          }
          return mode === "validation" ? Promise.resolve(error.message) : Promise.reject(error);
        });
      const closed = dialogs.input({ ...required, submit });
      const dialog = top(InputDialogRef);
      dialog.setValue("Client work");
      await dialog.submit();
      expect(dialog.error()).toContain("gateway exploded");
      expect(dialog.invalid()).toBe(true);
      expect(dialog.value()).toBe("Client work");
      expect(dialog.canSubmit()).toBe(true);
      expect(dialog.focusRequests()).toBe(1);
      void dialog.submit();
      expect(dialog.error()).toBeNull();
      expect(dialog.invalid()).toBe(false);
      retry.resolve(null);
      await expect(closed).resolves.toBe("Client work");
      expect(submit).toHaveBeenCalledTimes(2);
    },
  );
});

describe("custom", () => {
  it("stacks, honors a refused dismissal and returns the content's value", async () => {
    let locked = true;
    const outer = dialogs.custom({ label: "Outer", content: Content, cancelValue: false });
    const inner = dialogs.openCustom<string | null, number>({
      label: "Inner",
      content: Content,
      data: 7,
      cancelValue: null,
      canCancel: () => !locked,
    });
    expect(inner.content()).toBe(Content);
    expect(inner.data).toBe(7);
    expect(dialogs.dialogs()).toHaveLength(2);
    expect(inner.cancel()).toBe(false);
    expect(dialogs.active()).toBe(inner);
    locked = false;
    inner.finish("done");
    inner.finish("again");
    await expect(inner.result).resolves.toBe("done");
    top(CustomDialogRef).cancel();
    await expect(outer).resolves.toBe(false);
  });

  it("drops lazy content that arrives after closing", async () => {
    const loading = deferred<typeof Content>();
    const dialog = dialogs.openCustom({
      label: "Lazy",
      content: { load: () => loading.promise },
      cancelValue: "closed",
    });
    expect(dialog.content()).toBeNull();
    dialog.cancel();
    loading.resolve(Content);
    await loading.promise;
    await expect(dialog.result).resolves.toBe("closed");
    expect(dialog.content()).toBeNull();
  });

  it("rejects and closes when content cannot load", async () => {
    const failed = dialogs.custom({
      label: "Lazy",
      content: { load: () => Promise.reject(new Error("chunk missing")) },
      cancelValue: null,
    });
    await expect(failed).rejects.toThrow("chunk missing");
    expect(dialogs.dialogs()).toEqual([]);
  });
});

describe("ui/src functions", () => {
  it("rejects without a provider instead of answering for the user", async () => {
    await expect(showConfirmDialog(prompt)).rejects.toThrow("provideUiDialogs");
  });

  it("reaches the service through the provider until it is destroyed", async () => {
    const injector = createEnvironmentInjector(
      [provideUiDialogs()],
      TestBed.inject(EnvironmentInjector),
    );
    const result = showInputDialog({ title: "Name", defaultValue: "Ada" });
    void top(InputDialogRef).submit();
    await expect(result).resolves.toBe("Ada");
    injector.destroy();
    await expect(showInputDialog({ title: "Name" })).rejects.toThrow("provideUiDialogs");
  });
});
