import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PluginCredentialInspection } from "@openclaw/gateway-protocol";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { installToasts } from "../../agents/state/testing/page-root";
import { createPluginCredentialEditor } from "./credential-editor";
import {
  createCredential,
  credentialPath as path,
  savedReference,
} from "./testing/credential-fixture";

function mount(credential?: PluginCredentialInspection) {
  const fixture = createCredential(credential);
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  };
  onTestFinished(destroy);
  const editor = runInInjectionContext(injector, () => createPluginCredentialEditor(fixture.props));
  TestBed.tick();
  return {
    ...fixture,
    editor,
    destroy,
    ready: () => vi.waitFor(() => expect(editor.view().loading).toBe(false)),
  };
}

describe("typed credentials", () => {
  it("saves on Enter once and not again on blur, unless it was edited", async () => {
    const page = mount();
    await page.ready();
    page.editor.typeLiteral("draft");
    page.onCommit.mockResolvedValueOnce(false);
    expect(page.editor.commitLiteral("draft", "enter")).toBe(true);
    await vi.waitFor(() => expect(page.editor.view().disabled).toBe(false));
    expect(page.editor.view().literal).toBe("draft");
    expect(page.editor.commitLiteral("draft", "blur")).toBe(false);
    page.editor.typeLiteral("draft-2");
    expect(page.editor.commitLiteral("draft-2", "blur")).toBe(true);
    await vi.waitFor(() => expect(page.editor.view().literal).toBe(""));
    expect(page.onCommit.mock.calls.map(([, value]) => value)).toEqual(["draft", "draft-2"]);
  });

  it("reveals a stored value only on request, never commits it and forgets it", async () => {
    const page = mount();
    await page.ready();
    expect(page.inspect).toHaveBeenCalledWith({ pluginId: "example", path, baseHash: "h1" });
    page.editor.toggleReveal();
    await vi.waitFor(() => expect(page.editor.view().literal).toBe("stored-secret"));
    expect(page.editor.commitLiteral("stored-secret", "blur")).toBe(false);
    page.editor.toggleReveal();
    expect(page.editor.view()).toMatchObject({ literal: "", revealed: false, configured: true });
    page.editor.toggleReveal();
    await vi.waitFor(() => expect(page.editor.view().literal).toBe("stored-secret"));
    page.setHash("h2");
    expect(page.editor.view().literal).toBe("");
    expect(page.onCommit).not.toHaveBeenCalled();
  });

  it("keeps a draft through a reconnect and config changes, but not for another field", async () => {
    const page = mount();
    await page.ready();
    page.editor.typeLiteral("draft");
    page.setHash("h2");
    page.reconnect();
    expect(page.editor.view().literal).toBe("draft");
    page.update({}, { path: ["plugins", "entries", "example", "config", "other"] });
    expect(page.editor.view().literal).toBe("");
  });

  it("drops everything when access is lost or the field is destroyed", async () => {
    const page = mount();
    await page.ready();
    page.editor.typeLiteral("draft");
    page.update({ canInspect: false });
    expect(page.editor.view()).toMatchObject({ literal: "", disabled: true });
    page.update({ canInspect: true });
    await page.ready();
    page.editor.typeLiteral("draft");
    page.destroy();
    expect(page.editor.view().literal).toBe("");
  });

  it("reports an unconfirmed save without the draft in the message", async () => {
    const toasts = installToasts();
    const page = mount();
    await page.ready();
    page.onCommit.mockImplementationOnce(async (_path, _value, report) => {
      expect(report("unconfirmed")).toBe(true);
      return false;
    });
    page.editor.typeLiteral("typed-secret");
    page.editor.commitLiteral("typed-secret", "enter");
    await vi.waitFor(() => expect(toasts()).toHaveLength(1));
    expect(JSON.stringify(toasts())).not.toContain("typed-secret");
    expect(page.editor.view().literal).toBe("typed-secret");
  });

  it("shows a failed read until it is retried", async () => {
    const page = mount();
    page.inspect.mockRejectedValueOnce(new Error("no answer"));
    page.setHash("h2");
    await vi.waitFor(() => expect(page.editor.view().readError).toContain("no answer"));
    expect(page.editor.view().canOpenReference).toBe(false);
    await page.editor.retry();
    expect(page.editor.view()).toMatchObject({ readError: null, canOpenReference: true });
  });
});

describe("credential references", () => {
  it("saves a valid reference and closes the dialog", async () => {
    const page = mount(savedReference());
    await page.ready();
    page.editor.openReference();
    expect(page.editor.dialog()?.reference.id).toBe("ORIGINAL_KEY");
    page.editor.typeId("not valid!");
    expect(page.editor.dialog()?.canSave).toBe(false);
    page.editor.typeId("NEW_KEY");
    const saved = page.editor.saveReference();
    expect(page.editor.dialog()).toMatchObject({ busy: true, saving: true, canSave: false });
    await saved;
    expect(page.onCommit).toHaveBeenCalledWith(
      path,
      { source: "env", provider: "default", id: "NEW_KEY" },
      expect.any(Function),
    );
    expect(page.editor.dialog()).toBeNull();
  });

  it("discards a submitted reference on cancel and keeps the dialog when that fails", async () => {
    const page = mount(savedReference());
    await page.ready();
    page.editor.openReference();
    page.onCommit.mockImplementationOnce(async (_path, _value, report) => {
      report("rejected");
      return false;
    });
    await page.editor.saveReference();
    expect(page.editor.dialog()?.failure?.title).toContain("rejected");
    page.onDiscard.mockImplementationOnce(async (report) => {
      report("discard-read-failed");
      return false;
    });
    await page.editor.dismissReference();
    expect(page.editor.dialog()?.failure?.title).toContain("reload");
    await page.editor.dismissReference();
    expect(page.onDiscard).toHaveBeenCalledTimes(2);
    expect(page.editor.dialog()).toBeNull();
  });

  it("closes without a discard when nothing was submitted", async () => {
    const page = mount(savedReference());
    await page.ready();
    page.editor.openReference();
    page.editor.typeId("OTHER");
    await page.editor.dismissReference();
    expect(page.onDiscard).not.toHaveBeenCalled();
    expect(page.editor.dialog()).toBeNull();
  });

  it("keeps a new save busy when one from before the reconnect completes", async () => {
    const page = mount(savedReference());
    await page.ready();
    const saves = [Promise.withResolvers<boolean>(), Promise.withResolvers<boolean>()];
    saves.forEach((save) => page.onCommit.mockImplementationOnce(() => save.promise));
    page.editor.openReference();
    const first = page.editor.saveReference();
    page.reconnect();
    await first;
    await page.ready();
    expect(page.editor.dialog()?.busy).toBe(false);
    const second = page.editor.saveReference();
    saves[0]?.resolve(true);
    await Promise.resolve();
    expect(page.editor.dialog()?.saving).toBe(true);
    saves[1]?.resolve(true);
    await second;
    expect(page.editor.dialog()).toBeNull();
  });

  it("blocks a draft whose config changed until it is read again", async () => {
    const page = mount(savedReference());
    await page.ready();
    page.editor.openReference();
    page.setHash("h2");
    expect(page.editor.dialog()).toMatchObject({ blocked: true, canSave: false, canRetry: true });
    expect(page.editor.dialog()?.failure?.title).toBe("Secret reference changed");
    await page.editor.retry();
    expect(page.editor.dialog()).toMatchObject({ blocked: false, failure: null });
  });

  it("shows a credential from the environment without editing it", async () => {
    const page = mount({ kind: "environment", envVar: "EXAMPLE_KEY" });
    await page.ready();
    expect(page.editor.view()).toMatchObject({ kind: "environment", canOpenReference: true });
    page.editor.openReference();
    expect(page.editor.dialog()).toMatchObject({ environment: "EXAMPLE_KEY", canSave: false });
    await page.editor.saveReference();
    expect(page.onCommit).not.toHaveBeenCalled();
  });

  it("lets a read-only field be inspected but not saved", async () => {
    const page = mount(savedReference());
    await page.ready();
    page.update({}, { disabled: true });
    page.editor.openReference();
    page.editor.typeId("OTHER");
    expect(page.editor.dialog()).toMatchObject({ blocked: true, canSave: false });
    await page.editor.saveReference();
    expect(page.onCommit).not.toHaveBeenCalled();
  });

  it("offers the providers of a source and keeps an unknown saved one", async () => {
    const page = mount(savedReference("KEY", "gone"));
    await page.ready();
    const configState = createInitialConfigState();
    configState.configForm = {
      secrets: { providers: { vault: { source: "exec" }, team: { source: "env" } } },
    };
    page.update({ configState });
    page.editor.openReference();
    const values = () => page.editor.dialog()?.providers.map(({ value }) => value);
    expect(values()).toEqual(["default", "team", "gone", null]);
    page.editor.chooseProvider(null);
    expect(page.editor.dialog()?.customProvider).toBe(true);
    page.editor.typeProvider("mine");
    page.editor.chooseSource("exec");
    expect(page.editor.dialog()?.customProvider).toBe(false);
    expect(values()).toEqual(["vault", "mine", null]);
  });
});
