import { ComponentRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PluginCredentialInspection } from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { installToasts } from "../../agents/state/testing/page-root";
import {
  createCredential,
  credentialPath as path,
  savedReference,
} from "../state/testing/credential-fixture";
import { PluginCredentialField } from "./credential-field";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => i18n.setLocale("en"));

type SelectElement = HTMLElement & { value: string };

/** The field with the behaviour of ui/src/pages/plugins/credential-editor.browser.test.tsx. */
async function mount(state?: PluginCredentialInspection) {
  onTestFinished(installDialogPolyfill());
  const credential = createCredential(state);
  credential.update({}, { descriptionId: "credential-help" } satisfies Partial<
    ReturnType<typeof credential.props>["field"]
  >);
  const help = document.body.appendChild(document.createElement("p"));
  help.id = "credential-help";
  help.textContent = "Provider-owned credential help.";
  const fixture = TestBed.createComponent(PluginCredentialField);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => {
    fixture.destroy();
    document.body.replaceChildren();
  });
  const ref: ComponentRef<PluginCredentialField> = fixture.componentRef;
  const settle = async () => {
    ref.setInput("credential", credential.props());
    await fixture.whenStable();
  };
  await settle();
  const editor: HTMLElement = fixture.nativeElement;
  const button = (text: string) =>
    [...editor.querySelectorAll<HTMLButtonElement>("button")].find(
      (candidate) => candidate.textContent?.trim() === text,
    )!;
  const wait = (assertion: () => void) =>
    vi.waitFor(async () => {
      await settle();
      assertion();
    });
  await wait(() => expect(editor.textContent).not.toContain("Loading"));
  return {
    ...credential,
    button,
    editor,
    settle,
    wait,
    get input() {
      return editor.querySelector<HTMLInputElement>(".plugin-credential__input input")!;
    },
    dialog: () => editor.querySelector<HTMLElement>("openclaw-modal-dialog"),
    identifier: () => editor.querySelector<HTMLInputElement>("label input")!,
    provider: () =>
      editor.querySelector<HTMLButtonElement>("openclaw-select-picker button[aria-haspopup]")!,
    async click(text: string) {
      expect(button(text), text).toBeDefined();
      button(text).click();
      await settle();
    },
    async open(text = "Edit reference") {
      const trigger = button(text);
      trigger.focus();
      trigger.click();
      await settle();
      return trigger;
    },
    async type(element: HTMLInputElement, value: string) {
      element.value = value;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      await settle();
    },
    async pickProvider(text: string) {
      this.provider().click();
      await settle();
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) =>
        node.textContent?.trim().startsWith(text),
      );
      expect(option, text).toBeDefined();
      option!.click();
      await settle();
    },
  };
}

const press = (input: HTMLInputElement, init: KeyboardEventInit = {}) =>
  input.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }),
  );
const eye = (editor: Element, action = "Show") =>
  editor.querySelector<HTMLButtonElement>(`[aria-label="${action} API key: Example API key"]`)!;

describe("a typed key", () => {
  it("keeps the stored value out of the field and reveals a draft without a read", async () => {
    const page = await mount();
    expect(page.input.getAttribute("aria-describedby")).toBe("credential-help");
    expect(page.input).toMatchObject({ value: "", type: "password", placeholder: "••••••••" });
    page.input.focus();
    page.input.blur();
    expect(page.onCommit).not.toHaveBeenCalled();
    await page.type(page.input, "synthetic-new-key");
    eye(page.editor).click();
    await page.settle();
    expect(page.input).toMatchObject({ type: "text", value: "synthetic-new-key" });
    expect(page.inspect).toHaveBeenCalledOnce();
    press(page.input);
    expect(page.onCommit).toHaveBeenCalledWith(path, "synthetic-new-key", expect.any(Function));
  });

  it("commits when the focus leaves the field, but not for its own eye", async () => {
    const page = await mount();
    const elsewhere = document.body.appendChild(document.createElement("button"));
    page.input.focus();
    await page.type(page.input, "synthetic-first-key");
    eye(page.editor).focus();
    expect(page.onCommit).not.toHaveBeenCalled();
    elsewhere.focus();
    expect(page.onCommit).toHaveBeenCalledExactlyOnceWith(
      path,
      "synthetic-first-key",
      expect.any(Function),
    );
  });

  it("does not take the Enter that ends a composition for a save", async () => {
    const page = await mount();
    await page.type(page.input, "synthetic-saved-ke");
    press(page.input, { keyCode: 229 });
    expect(page.onCommit).not.toHaveBeenCalled();
  });

  it("reveals a stored key only on request and drops it when hidden", async () => {
    const page = await mount();
    eye(page.editor).click();
    await page.wait(() =>
      expect(page.input).toMatchObject({ value: "stored-secret", type: "text" }),
    );
    page.input.focus();
    page.input.blur();
    expect(page.onCommit).not.toHaveBeenCalled();
    eye(page.editor, "Hide").click();
    await page.settle();
    expect(page.input).toMatchObject({ value: "", type: "password" });
    expect(page.editor.innerHTML).not.toContain("stored-secret");
  });

  it("names an unusable saved value in the description of the field", async () => {
    const page = await mount({ kind: "invalid" });
    expect(page.input.getAttribute("aria-invalid")).toBe("true");
    const texts = page.input
      .getAttribute("aria-describedby")!
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);
    expect(texts).toEqual([
      "Provider-owned credential help.",
      "OpenClaw can’t use the saved value. Enter a new value or use a secret reference.",
    ]);
    expect(page.editor.querySelector('[role="alert"]')).toBeNull();
  });

  it("retries a failed read without replacing the field", async () => {
    const page = await mount();
    const { input } = page;
    page.inspect.mockRejectedValueOnce(new Error("Inspection unavailable"));
    page.setHash("h2");
    await page.wait(() => expect(page.editor.textContent).toContain("Inspection unavailable"));
    expect(page.input).toBe(input);
    const retry = page.editor.querySelector<HTMLElement>('[role="alert"] app-retry-action *')!;
    retry.click();
    await page.wait(() => expect(page.editor.querySelector('[role="alert"]')).toBeNull());
    expect(page.input).toBe(input);
    expect(page.inspect).toHaveBeenLastCalledWith({ pluginId: "example", path, baseHash: "h2" });
  });
});

describe("a secret reference", () => {
  it("saves another source, a typed provider and a name", async () => {
    const page = await mount(savedReference("ORIGINAL_KEY", "original"));
    expect(page.editor.textContent).toContain("From env");
    const trigger = await page.open();
    expect(page.provider().textContent).toContain("original");
    expect(page.identifier().value).toBe("ORIGINAL_KEY");
    await page.pickProvider("Enter another provider…");
    const custom = () =>
      page.editor.querySelector<HTMLInputElement>('input[aria-label="Custom provider alias"]')!;
    await page.wait(() => expect(document.activeElement).toBe(custom()));
    await page.type(custom(), "changed");
    await page.click("Cancel");
    expect(page.onCommit).not.toHaveBeenCalled();
    await page.wait(() => expect(document.activeElement).toBe(trigger));

    await page.open();
    expect(page.provider().textContent).toContain("original");
    const select = page.editor.querySelector<SelectElement>("app-settings-select cds-select")!;
    select.dispatchEvent(
      new CustomEvent("cds-select-selected", { bubbles: true, detail: { value: "File" } }),
    );
    await page.settle();
    await page.pickProvider("Enter another provider…");
    await page.type(custom(), "changed");
    await page.type(page.identifier(), "/changed/key");
    await page.click("Save");
    expect(page.onCommit).toHaveBeenCalledExactlyOnceWith(
      path,
      { source: "file", provider: "changed", id: "/changed/key" },
      expect.any(Function),
    );
    await page.wait(() => expect(page.dialog()).toBeNull());
  });

  it("stays open while it saves", async () => {
    const page = await mount(savedReference());
    const pending = Promise.withResolvers<boolean>();
    page.onCommit.mockReturnValue(pending.promise);
    await page.open();
    await page.click("Save");
    expect(page.button("Cancel").disabled).toBe(true);
    expect(page.button("Saving…")).toBeDefined();
    const dismissal = new CustomEvent("modal-cancel", { bubbles: true, cancelable: true });
    page.dialog()!.dispatchEvent(dismissal);
    await page.settle();
    expect(dismissal.defaultPrevented).toBe(true);
    expect(page.dialog()).not.toBeNull();
    pending.resolve(true);
    await page.wait(() => expect(page.dialog()).toBeNull());
  });

  it("keeps the dialog and its draft when a save is not confirmed", async () => {
    const toasts = installToasts();
    const page = await mount(savedReference());
    page.onCommit.mockImplementationOnce(async (_path, _value, report) => {
      report("unconfirmed");
      return false;
    });
    await page.open();
    await page.type(page.identifier(), "CHANGED_KEY");
    await page.click("Save");
    await page.wait(() => expect(page.button("Save").disabled).toBe(false));
    expect(toasts().map(({ message }) => message)).toEqual([
      "OpenClaw couldn’t confirm the save. Your draft is still here.",
    ]);
    expect(page.dialog()!.querySelector('[role="alert"]')).toBeNull();
    expect(page.identifier().value).toBe("CHANGED_KEY");
  });

  it("says that the configuration changed and does not save over it", async () => {
    const page = await mount(savedReference());
    await page.open();
    page.setHash("h2");
    await page.settle();
    expect(page.dialog()!.querySelector('[role="alert"]')?.textContent).toContain(
      "Configuration changed",
    );
    expect(page.button("Save").disabled).toBe(true);
    page.update({ canInspect: false });
    await page.settle();
    expect(page.dialog()).toBeNull();
    expect(page.onCommit).not.toHaveBeenCalled();
  });

  it("only shows where a key from the environment comes from", async () => {
    const page = await mount({ kind: "environment", envVar: "EXAMPLE_KEY" });
    await page.open("View source");
    expect(page.dialog()!.querySelector("input")).toBeNull();
    expect(page.dialog()!.textContent).toContain("Change that environment variable at its source");
    expect(page.button("Save")).toBeUndefined();
    expect(page.button("Cancel")).toBeUndefined();
  });

  it("lets an administrator look at a reference that is read-only", async () => {
    const page = await mount(savedReference("EXAMPLE_KEY"));
    page.update({}, { disabled: true });
    await page.settle();
    await page.open();
    expect(page.button("Save").disabled).toBe(true);
    expect(page.identifier().disabled).toBe(true);
    expect(page.provider().disabled).toBe(true);
  });
});
