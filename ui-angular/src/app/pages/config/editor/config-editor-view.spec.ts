import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { warmJson5 } from "@ui/lib/json5-runtime.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import type { ConfigEditor, ConfigEditorInput } from "./config-editor";
import { ConfigEditorPrelude, ConfigEditorView } from "./config-editor-view";
import { mountConfigEditor, objectSchema } from "./testing/config-editor-fixture";

prepareJsdomForCarbon();
// What loads later than the page is there already, so that no test waits for it.
beforeAll(async () => {
  await Promise.all([warmJson5(), import("./form.section")]);
});

const prelude = signal(false);

@Component({
  imports: [ConfigEditorPrelude, ConfigEditorView],
  template: `
    <app-config-editor [editor]="editor()">
      @if (prelude()) {
        <ng-template appConfigEditorPrelude><p class="prelude">Own row</p></ng-template>
      }
    </app-config-editor>
  `,
})
class Host {
  readonly editor = input.required<ConfigEditor>();
  protected readonly prelude = prelude;
}

function render(overrides: Partial<ConfigEditorInput> = {}) {
  const mounted = mountConfigEditor(overrides);
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput("editor", mounted.editor);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
    prelude.set(false);
  });
  flush();
  function find<T extends HTMLElement>(selector: string, type: new () => T): T {
    const found = element.querySelector(selector);
    if (!(found instanceof type)) throw new Error(`Missing ${selector}`);
    return found;
  }
  return {
    get props() {
      return mounted.props;
    },
    patch: mounted.patch,
    update: mounted.update,
    editor: mounted.editor,
    element,
    find,
    text: (selector?: string) =>
      (selector ? find(selector, HTMLElement) : element).textContent?.replace(/\s+/g, " ").trim(),
    button(label: string) {
      const found = [...element.querySelectorAll<HTMLElement>("button, cds-button")].find(
        (button) => button.textContent?.trim() === label,
      );
      if (!found) throw new Error(`Missing button ${label}`);
      return found as HTMLButtonElement;
    },
  };
}

const gatewaySchema = objectSchema({ gateway: objectSchema({ mode: { type: "string" } }) });
const rawDraft = {
  formMode: "raw",
  raw: '{"gateway":{"mode":"remote"}}',
  originalRaw: '{"gateway":{"mode":"local"}}',
} as const;

describe("form", () => {
  it("shows the generated form with rows of the page above it", async () => {
    prelude.set(true);
    const view = render({
      schema: gatewaySchema,
      uiHints: { "gateway.mode": { advanced: false } },
      formValue: { gateway: { mode: "local" } },
      activeSection: "gateway",
    });
    await waitForSettled(() =>
      expect(view.find("input.settings-input", HTMLInputElement).value).toBe("local"),
    );
    const group = view.find("#config-section-gateway .settings-group", HTMLElement);
    expect(group.querySelector(".prelude")).not.toBeNull();
    const field = view.find("input.settings-input", HTMLInputElement);
    field.value = "remote";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    expect(view.props.onFormPatch).toHaveBeenLastCalledWith(["gateway", "mode"], "remote");
  });

  it("keeps the fields and the setup, locked, while the schema is read again", async () => {
    const view = render({
      schema: objectSchema({
        gateway: objectSchema({ mode: { type: "string" } }),
        wizard: objectSchema({ appRecommendations: { type: "boolean" } }),
      }),
      formValue: { gateway: { mode: "local" }, wizard: { appRecommendations: true } },
      forceShowAdvanced: true,
    });
    await waitForSettled(() => view.find("input.settings-input", HTMLInputElement));
    const field = view.find("input.settings-input", HTMLInputElement);
    const setup = view.find("#config-section-wizard", HTMLDetailsElement);
    expect(setup.open).toBe(false);
    setup.open = true;
    const refresh = Promise.withResolvers<{ ok: false; error: string }>();
    view.update({ schemaLoading: true, schemaRead: refresh.promise });
    expect(field.disabled).toBe(true);
    expect(view.element.querySelector(".config-loading")).toBeNull();
    expect(view.find(".config-content", HTMLElement).getAttribute("aria-busy")).toBe("true");
    refresh.resolve({ ok: false, error: "Synthetic schema refresh unavailable" });
    view.update({ schemaLoading: false });
    await waitForSettled(() =>
      expect(view.text('.config-content-callout [role="alert"]')).toContain(
        "Synthetic schema refresh unavailable",
      ),
    );
    expect(view.find("input.settings-input", HTMLInputElement)).toBe(field);
    expect(field.disabled).toBe(false);
    expect(view.find("#config-section-wizard", HTMLDetailsElement)).toBe(setup);
    expect(setup.open).toBe(true);
  });

  it("names settings that need the raw editor", () => {
    const view = render({
      schema: objectSchema({
        gateway: objectSchema({ opaque: { anyOf: [{ type: "string" }, {}] } }),
      }),
      formValue: { gateway: { opaque: "custom" } },
      activeSection: "gateway",
    });
    expect(view.text(".config-content-callout")).toContain(
      "1 setting in this config can only be edited as text: gateway.opaque Open Raw editor",
    );
    expect(view.text(".config-content-callout code")).toBe("gateway.opaque");
    view.button("Open Raw editor").click();
    expect(view.props.onFormModeChange).toHaveBeenCalledWith("raw");
  });
});

describe("reading", () => {
  it("offers a retry and keeps the focus through it", async () => {
    const failed = () => Promise.resolve({ ok: false as const, error: "Request failed" });
    const view = render({ configLoaded: false, configRead: failed() });
    const retry = await waitForSettled(() => view.find("cds-button", HTMLElement));
    expect(retry.textContent?.replace(/\s+/g, " ").trim()).toBe("Retry Settings");
    retry.focus();
    const again = Promise.withResolvers<{ ok: false; error: string }>();
    vi.mocked(view.props.onRetryConfig).mockImplementation(() => {
      view.update({ configRead: again.promise });
      return undefined;
    });
    retry.click();
    expect(view.props.onRetryConfig).toHaveBeenCalledOnce();
    flush();
    expect(view.find(".config-loading", HTMLElement).getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(view.find(".config-content", HTMLElement));
    again.resolve({ ok: false, error: "Still down" });
    await waitForSettled(() =>
      expect(document.activeElement).toBe(view.find("cds-button", HTMLElement)),
    );
  });

  it("says why there is nothing to edit", () => {
    const view = render({ configLoaded: false, configReadAccess: "denied" });
    const denied = view.text(".settings-empty");
    expect(denied).toBeTruthy();
    view.update({ configReadAccess: "available", connected: false });
    expect(view.text(".settings-empty")).not.toBe(denied);
  });

  it("dismisses the warning about an invalid configuration, and keeps its reasons", () => {
    const view = render({
      schema: gatewaySchema,
      valid: false,
      configPath: "/test/first.json5",
      formValue: { gateway: { mode: "invalid" } },
      issues: [{ path: "gateway.mode", message: "Invalid mode" }],
    });
    expect(view.text(".config-validity-warning")).toContain(
      "OpenClaw couldn’t validate the saved Gateway settings.",
    );
    view.find('.config-validity-warning button[aria-label="Dismiss warning"]', HTMLElement).click();
    flush();
    expect(view.element.querySelector(".config-validity-warning")).toBeNull();
    expect(view.text()).toContain("Invalid mode");
    view.update({ configPath: "/test/second.json5" });
    expect(view.element.querySelector(".config-validity-warning")).not.toBeNull();
  });
});

describe("sections", () => {
  it("connects the tabs with the panel", () => {
    const view = render({ schema: objectSchema({ gateway: objectSchema({}) }) });
    const panel = view.find("#config-section-panel", HTMLElement);
    expect(panel.getAttribute("role")).toBe("tabpanel");
    const labelledBy = panel.getAttribute("aria-labelledby");
    expect(document.getElementById(labelledBy ?? "")?.textContent?.trim()).toBe("Settings");
    view.find("#config-sections-tab-gateway", HTMLElement).click();
    expect(view.props.onSectionChange).toHaveBeenCalledWith("gateway");
  });

  it("opens and closes the groups of the accordion", () => {
    const view = render({
      settingsLayout: "accordion",
      includeVirtualSections: false,
      includeSections: ["env"],
      schema: objectSchema({ env: objectSchema({}) }),
    });
    const header = view.find(".config-accordion-group__header", HTMLButtonElement);
    const items = document.getElementById(header.getAttribute("aria-controls") ?? "");
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(items?.hidden).toBe(true);
    header.click();
    expect(view.props.onSectionChange).toHaveBeenCalledWith("env");
    view.update({ activeSection: "env" });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(items?.hidden).toBe(false);
    expect(
      view.find(".config-accordion-group__item--active", HTMLElement).getAttribute("aria-current"),
    ).toBe("true");
  });
});

describe("raw editor", () => {
  it("offers its commands and the way back to the form", async () => {
    const view = render({ ...rawDraft, onOpenFile: vi.fn() });
    expect(view.button("Raw").getAttribute("aria-pressed")).toBe("true");
    for (const [label, command] of [
      ["Open", view.props.onOpenFile],
      ["Discard", view.props.onRawDiscard],
      ["Save", view.props.onSave],
    ] as const) {
      await waitForSettled(() => expect(view.button(label).disabled).toBe(false));
      view.button(label).click();
      expect(command).toHaveBeenCalledOnce();
    }
    view.button("Form").click();
    expect(view.props.onFormModeChange).toHaveBeenCalledWith("form");
  });

  it("shows a running save in the button and locks the text", async () => {
    const saved = Promise.withResolvers<boolean>();
    const view = render({ ...rawDraft, onSave: vi.fn(() => saved.promise) });
    const save = view.button("Save");
    const text = view.find("textarea", HTMLTextAreaElement);
    save.focus();
    save.click();
    await waitForSettled(() => expect(save.getAttribute("aria-busy")).toBe("true"));
    expect(save.textContent?.trim()).toBe("Saving…");
    expect(text.disabled).toBe(true);
    save.click();
    expect(view.props.onSave).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(save);
    view.update({ originalRaw: rawDraft.raw });
    saved.resolve(true);
    await waitForSettled(() => expect(save.textContent?.trim()).toBe("Save"));
    expect(save.disabled).toBe(true);
    await waitForSettled(() => expect(document.activeElement).toBe(text));
  });

  it("goes on to the reveal button after a save while the text is hidden", async () => {
    const raw = JSON.stringify({ openai: { apiKey: "supersecret" } });
    const view = render({
      formMode: "raw",
      raw,
      originalRaw: "{}",
      formValue: { openai: { apiKey: "supersecret" } },
      onSave: vi.fn(async () => {
        view.update({ originalRaw: raw });
        return true;
      }),
    });
    view.button("Save").focus();
    view.button("Save").click();
    await waitForSettled(() =>
      expect(document.activeElement).toBe(view.find(".config-raw-toggle", HTMLButtonElement)),
    );
    expect(view.button("Save").disabled).toBe(true);
  });

  it("keeps the text field, its focus and selection through an edit", () => {
    const view = render({ ...rawDraft, raw: rawDraft.originalRaw });
    vi.mocked(view.props.onRawChange).mockImplementation((raw) => view.update({ raw }));
    const field = view.find(".config-raw-field textarea", HTMLTextAreaElement);
    expect(field.labels?.[0]?.textContent).toBe("Raw config (JSON/JSON5)");
    field.focus();
    field.value = "{a: 2}";
    field.setSelectionRange(3, 6);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    expect(view.props.raw).toBe("{a: 2}");
    expect(view.find("textarea", HTMLTextAreaElement)).toBe(field);
    expect(document.activeElement).toBe(field);
    expect([field.value, field.selectionStart, field.selectionEnd]).toEqual(["{a: 2}", 3, 6]);
  });

  it("does not make a draft of the old text again after going back to it", () => {
    const view = render({ ...rawDraft });
    const { originalRaw } = rawDraft;
    const newest = '{"gateway":{"mode":"tunnel"}}';
    // The draft is gone with the saved text, and the config that somebody else changed appears.
    vi.mocked(view.props.onRawChange).mockImplementation((raw) =>
      view.patch(raw === originalRaw ? { raw: newest, originalRaw: newest } : { raw }),
    );
    const field = view.find(".config-raw-field textarea", HTMLTextAreaElement);
    field.value = originalRaw;
    // A browser sends several events for a text of several lines, without drawing in between.
    field.dispatchEvent(new Event("input", { bubbles: true }));
    expect(field.value).toBe(newest);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    expect(view.props).toMatchObject({ raw: newest, originalRaw: newest });
    expect(field.value).toBe(newest);
    expect(view.button("Save").disabled).toBe(true);
  });

  it("compares the draft without editing it", async () => {
    const view = render({ ...rawDraft });
    const changes = view.button("View pending changes");
    expect(changes.getAttribute("aria-expanded")).toBe("false");
    changes.click();
    await waitForSettled(() => expect(view.text(".config-diff__path")).toBe("gateway.mode"));
    expect(changes.getAttribute("aria-expanded")).toBe("true");
    expect(view.text(".config-diff__values")).toBe('"local"→"remote"');
    expect(view.props.onRawChange).not.toHaveBeenCalled();
    view.update({ raw: rawDraft.originalRaw });
    expect(view.element.querySelector(".config-diff")).toBeNull();
    expect(changes.classList.contains("none")).toBe(true);
  });

  it("never puts a hidden secret into the page", async () => {
    const raw = JSON.stringify({ openai: { apiKey: "supersecret" } });
    const view = render({
      formMode: "raw",
      raw,
      originalRaw: raw,
      formValue: { openai: { apiKey: "supersecret" } },
    });
    expect(view.text(".settings-count")).toBe("1 secret redacted");
    expect(view.text(".config-raw-field app-inline-alert")).toBe(
      "1 sensitive value hidden. Use the reveal button above to edit the raw config.",
    );
    expect(view.element.querySelector("textarea")).toBeNull();
    expect(view.element.innerHTML).not.toContain("supersecret");
    const reveal = view.find(".config-raw-toggle", HTMLButtonElement);
    expect(reveal.getAttribute("aria-pressed")).toBe("false");
    reveal.click();
    flush();
    expect(reveal.getAttribute("aria-pressed")).toBe("true");
    expect(view.text(".settings-count")).toBe("1 secret visible");
    expect(view.find("textarea", HTMLTextAreaElement).value).toBe(raw);
  });
});

describe("setup", () => {
  it("stays collapsed on Advanced and edits consent without exposing machine state", async () => {
    const wizard = {
      accessMode: "full",
      appRecommendations: true,
      lastRunVersion: "2026.8.30",
      lastRunCommand: "onboard",
      securityAcknowledgedAt: "2026-08-29T12:00:00Z",
    };
    const { element, find, props } = render({
      settingsLayout: "accordion",
      formValue: { wizard },
      schema: objectSchema({
        wizard: objectSchema({
          accessMode: { type: "string", enum: ["full", "guarded"] },
          appRecommendations: { type: "boolean" },
          lastRunVersion: { type: "string" },
          lastRunCommand: { type: "string" },
          securityAcknowledgedAt: { type: "string" },
        }),
      }),
    });
    const setup = await waitForSettled(() => find("#config-section-wizard", HTMLDetailsElement));
    expect(setup.open).toBe(false);
    expect(setup.textContent).toContain(wizard.lastRunVersion);
    expect(setup.textContent).not.toContain(wizard.securityAcknowledgedAt);
    expect(setup.querySelectorAll("input, textarea, select, cds-text-input")).toHaveLength(0);
    const access = setup.querySelector("cds-radio-button-group");
    const guarded = [...setup.querySelectorAll("cds-radio-button")].at(-1);
    if (!access || !guarded) throw new Error("Expected the access choices");
    access.value = guarded.value;
    access.dispatchEvent(
      new CustomEvent("cds-radio-button-group-changed", { detail: { value: guarded.value } }),
    );
    expect(props.onFormPatch).toHaveBeenLastCalledWith(["wizard", "accessMode"], "guarded");
    await setup.querySelector("cds-toggle")?.updateComplete;
    setup.querySelector("cds-toggle")?.shadowRoot?.querySelector("button")?.click();
    expect(props.onFormPatch).toHaveBeenLastCalledWith(["wizard", "appRecommendations"], false);
    expect(element.querySelectorAll("app-config-setup")).toHaveLength(1);
  });
});
