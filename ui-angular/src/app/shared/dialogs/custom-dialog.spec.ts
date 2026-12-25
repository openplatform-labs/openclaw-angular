import {
  ApplicationRef,
  Component,
  createComponent,
  inject,
  signal,
  viewChild,
  type TemplateRef,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DIALOG_REF } from "../../core/dialogs/dialog-ref";
import { ModalDialog } from "./modal-dialog";
import { installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";
import { renderDialogPage } from "./testing/dialog-page";

@Component({
  template: `
    <button data-modal-primary-focus id="done" (click)="ref.finish(ref.data)">Done</button>
  `,
})
class Content {
  protected readonly ref = inject(DIALOG_REF);
  constructor() {
    inject(ModalDialog).width.set("400px");
  }
}

@Component({
  template: `
    <ng-template #content let-ref>
      <button data-modal-primary-focus id="from-template" (click)="ref.finish('template')">
        {{ ref.label }}
      </button>
    </ng-template>
  `,
})
class Owner {
  readonly template = viewChild.required<TemplateRef<unknown>>("content");
}

let dom: ReturnType<typeof installDialogDom>;
let page: Awaited<ReturnType<typeof renderDialogPage>>;
const options = { label: "Move the session", cancelValue: "cancelled" };

beforeEach(async () => {
  dom = installDialogDom();
  page = await renderDialogPage(dom);
});
afterEach(() => {
  vi.useRealTimers();
  dom.restore();
});

describe("CustomDialog", () => {
  it("gives a component its dialog and the shell", async () => {
    const result = page.dialogs.custom({ ...options, content: Content, data: "moved" });
    await page.settle();
    const host = openModals()[0]!;
    expect(nativeDialog(host).getAttribute("aria-label")).toBe("Move the session");
    expect(host.style.getPropertyValue("--openclaw-modal-width")).toBe("400px");
    expect(document.activeElement?.id).toBe("done");
    document.getElementById("done")!.click();
    await expect(result).resolves.toBe("moved");
    await page.settle();
    expect(document.activeElement).toBe(page.trigger);
  });

  it("follows a name that changes with the content", async () => {
    const step = signal("Sign in");
    void page.dialogs.custom({ ...options, label: () => step(), content: Content });
    await page.settle();
    const host = openModals()[0]!;
    expect(nativeDialog(host).getAttribute("aria-label")).toBe("Sign in");
    step.set("Confirm");
    await page.settle();
    expect(nativeDialog(host).getAttribute("aria-label")).toBe("Confirm");
  });

  it("gives a template its dialog", async () => {
    // TestBed.createComponent() would remove the page.
    const app = TestBed.inject(ApplicationRef);
    const owner = createComponent(Owner, { environmentInjector: app.injector });
    app.attachView(owner.hostView);
    await page.settle();
    const result = page.dialogs.custom({
      ...options,
      content: owner.instance.template(),
    });
    await page.settle();
    const button = document.getElementById("from-template")!;
    expect(button.textContent?.trim()).toBe("Move the session");
    expect(document.activeElement).toBe(button);
    button.click();
    await expect(result).resolves.toBe("template");
    owner.destroy();
  });

  it("asks the owner before it closes", async () => {
    let mayClose = false;
    const result = page.dialogs.custom({
      ...options,
      content: Content,
      canCancel: () => mayClose,
    });
    await page.settle();
    press("Escape");
    press("Escape");
    await page.settle();
    expect(openModals()).toHaveLength(1);
    mayClose = true;
    press("Escape");
    await expect(result).resolves.toBe("cancelled");
  });

  it("opens at once when its content loads fast, and with a loading text when it does not", async () => {
    let deliver!: (content: typeof Content) => void;
    const load = () => new Promise<typeof Content>((resolve) => (deliver = resolve));
    const first = page.dialogs.openCustom({ ...options, content: { load } });
    await page.settle();
    expect(openModals()).toEqual([]);
    deliver(Content);
    await page.settle();
    expect(document.activeElement?.id).toBe("done");
    first.abort();
    await page.settle();

    const second = page.dialogs.openCustom({ ...options, content: { load } });
    await page.settle();
    await vi.waitFor(() => expect(openModals()).toHaveLength(1));
    await page.settle();
    const dialog = nativeDialog(openModals()[0]!);
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain("Loading");
    expect(document.activeElement).toBe(dialog);
    deliver(Content);
    await page.settle();
    expect(nativeDialog(openModals()[0]!)).toBe(dialog);
    expect(document.activeElement?.id).toBe("done");
    second.abort();
    await page.settle();
    expect(document.activeElement).toBe(page.trigger);
  });

  it("can be left while its content still loads", async () => {
    const result = page.dialogs.custom({
      ...options,
      content: { load: () => new Promise(() => undefined) },
    });
    await vi.waitFor(() => expect(openModals()).toHaveLength(1));
    press("Escape", nativeDialog(openModals()[0]!));
    await expect(result).resolves.toBe("cancelled");
  });

  it("reports content that does not load", async () => {
    const result = page.dialogs.custom({
      ...options,
      content: { load: () => Promise.reject(new Error("offline")) },
    });
    await expect(result).rejects.toThrow("offline");
    await page.settle();
    expect(openModals()).toEqual([]);
  });
});
