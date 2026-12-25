import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { button, installDialogDom, press } from "../dialogs/testing/dialog-dom";
import { AgentCreateDialog, type NewAgentIdentity } from "./agent-create-dialog";
import { DRAWN, drawAvatars } from "./testing/avatar-drawing";
import { createIdentityContext, type IdentityContextOptions } from "./testing/identity-context";

@Component({
  imports: [AgentCreateDialog],
  template: `
    <openclaw-agent-create-dialog
      [browsable]="browsable()"
      (dismissed)="dismissed()"
      (browseTemplates)="browse()"
      (create)="create($event)"
    />
  `,
})
class Host {
  readonly browsable = signal(true);
  readonly dismissed = vi.fn();
  readonly browse = vi.fn();
  readonly create = vi.fn<(identity: NewAgentIdentity) => void>();
}

let dom: ReturnType<typeof installDialogDom>;
const get = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const field = () => get<HTMLElementTagNameMap["cds-text-input"]>("cds-text-input");
const submit = () => get<HTMLElementTagNameMap["cds-button"]>('[data-action="submit"]');
const alert = () => get(".agent-create-dialog__alert").textContent.trim();
const preview = () => document.querySelector(".agent-create-dialog__preview img");

async function render(options: IdentityContextOptions = {}) {
  drawAvatars();
  const app = createIdentityContext({ agents: [{ id: "main" }], ...options });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: app.context }],
  });
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  fixture.autoDetectChanges();
  const settle = async () => {
    for (let round = 0; round < 2; round += 1) {
      await fixture.whenStable();
      await vi.dynamicImportSettled();
      await dom.completeFrames();
    }
  };
  await settle();
  const type = async (value: string, into: HTMLElement = field()) => {
    const native = into.shadowRoot!.querySelector<HTMLInputElement>("input, textarea")!;
    native.value = value;
    native.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    await settle();
  };
  const show = async (label: string) => {
    const tab = [...document.querySelectorAll<HTMLElement>("cds-content-switcher-item")].find(
      (item) => item.textContent.trim() === label,
    )!;
    tab.click();
    await settle();
  };
  const upload = async (file: File) => {
    const input = get<HTMLInputElement>("input[type=file]");
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change"));
    await settle();
  };
  return { ...app, host: fixture.componentInstance, settle, type, show, upload };
}

describe("AgentCreateDialog", () => {
  beforeEach(() => (dom = installDialogDom()));
  afterEach(() => dom.restore());

  it("needs a name and creates once, without a picture", async () => {
    const { host, settle, type } = await render();
    expect(field().placeholder).toBe("Name your agent");
    expect(field().hasAttribute("data-modal-primary-focus")).toBe(true);
    expect(preview()).toBeNull();
    expect(submit().disabled).toBe(true);
    await type("   ");
    press("Enter", field());
    expect(host.create).not.toHaveBeenCalled();
    await type("  Scout  ");
    expect(submit().disabled).toBe(false);
    submit().click();
    press("Enter", field());
    await settle();
    expect(host.create).toHaveBeenCalledExactlyOnceWith({ name: "Scout", avatar: null });
    expect(host.dismissed).not.toHaveBeenCalled();
  });

  it("creates with Enter, but not with the one that ends a composition", async () => {
    const { host, type } = await render();
    await type("김");
    const enter = { key: "Enter", bubbles: true, cancelable: true };
    field().dispatchEvent(new KeyboardEvent("keydown", { ...enter, isComposing: true }));
    expect(host.create).not.toHaveBeenCalled();
    expect(press("Enter", field()).defaultPrevented).toBe(true);
    expect(host.create).toHaveBeenCalledOnce();
  });

  it("takes a ready-made character", async () => {
    const { host, type } = await render();
    await type("Scout");
    get(".avatar-picker__preset").click();
    await vi.waitFor(() => expect(preview()?.getAttribute("src")).toBe(DRAWN));
    submit().click();
    expect(host.create).toHaveBeenCalledExactlyOnceWith({ name: "Scout", avatar: DRAWN });
  });

  it("generates first, then saves, and can start over", async () => {
    const answer = Promise.withResolvers<unknown>();
    const request = vi.fn(() => answer.promise);
    const { host, settle, show, type } = await render({ request });
    await type("Sky helper");
    await show("Generate");
    expect([submit().textContent.trim(), submit().disabled]).toEqual(["Generate", true]);
    await type("A cloud", get("cds-textarea"));
    submit().click();
    await settle();
    expect(request).toHaveBeenCalledExactlyOnceWith("agents.avatar.generate", {
      agentId: "main",
      prompt: "A cloud",
    });
    expect([submit().textContent.trim(), submit().disabled]).toEqual(["Generating…", true]);
    answer.resolve({ name: "Cloud", description: "", svg: "<svg/>" });
    await vi.waitFor(() => expect(preview()).not.toBeNull());
    await settle();
    expect(submit().textContent.trim()).toBe("Save");
    expect(host.create).not.toHaveBeenCalled();
    button("Reset").click();
    await settle();
    expect(preview()).toBeNull();
    expect(submit().textContent.trim()).toBe("Generate");
    await type("A cloud", get("cds-textarea"));
    submit().click();
    await vi.waitFor(() => expect(preview()).not.toBeNull());
    await settle();
    submit().click();
    expect(host.create).toHaveBeenCalledExactlyOnceWith({ name: "Sky helper", avatar: DRAWN });
  });

  it("keeps the draft when a file cannot be used", async () => {
    const { host, show, type, upload } = await render();
    await type("Scout");
    await show("Upload");
    await upload(new File(["text"], "notes.txt", { type: "text/plain" }));
    expect(alert()).toContain("Couldn’t use that image");
    expect(field().value).toBe("Scout");
    expect(submit().disabled).toBe(false);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 9, height: 9, close() {} }));
    await upload(new File(["picture"], "avatar.png", { type: "image/png" }));
    await vi.waitFor(() => expect(preview()?.getAttribute("src")).toBe(DRAWN));
    expect(alert()).toBe("");
    submit().click();
    expect(host.create).toHaveBeenCalledExactlyOnceWith({ name: "Scout", avatar: DRAWN });
  });

  it("says why nobody can create an agent, as soon as that changes", async () => {
    const { context, emit, host, settle, type } = await render({ scopes: ["operator.read"] });
    await type("Scout");
    expect(alert()).toBe("You need admin access to create an agent.");
    expect(submit().disabled).toBe(true);
    press("Enter", field());
    expect(host.create).not.toHaveBeenCalled();
    const hello = context.gateway.snapshot.hello!;
    emit({ hello: { ...hello, auth: { ...hello.auth!, scopes: ["operator.admin"] } } });
    await settle();
    expect(alert()).toBe("");
    expect(submit().disabled).toBe(false);
    emit({ phase: "reconnecting" });
    await settle();
    expect(alert()).not.toBe("");
    expect(field().value).toBe("Scout");
  });

  it("asks for no picture without the permission to generate one", async () => {
    const request = vi.fn();
    const { settle, show, type } = await render({ request, methods: ["agents.create"] });
    await show("Generate");
    await type("A cloud", get("cds-textarea"));
    submit().click();
    await settle();
    expect(request).not.toHaveBeenCalled();
    expect(alert()).not.toBe("");
  });

  it("can be dismissed, or left for the templates", async () => {
    const { host, settle } = await render();
    button("Cancel").click();
    expect(host.dismissed).toHaveBeenCalledOnce();
    const templates = get<HTMLAnchorElement>(".agent-create-dialog__templates");
    expect(templates.getAttribute("href")).toContain("templates");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    templates.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(host.browse).toHaveBeenCalledOnce();
    host.browsable.set(false);
    await settle();
    expect(document.querySelector(".agent-create-dialog__templates")).toBeNull();
    expect(host.create).not.toHaveBeenCalled();
  });
});
