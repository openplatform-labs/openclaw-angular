import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import { retainCreatedComposer } from "@ui/pages/new-session/creation-composer-registry.ts";
import { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import { memoryStorage, SEND_METHODS } from "../send-engine/testing/chat-send-host";
import { createPaneApplication, sessionRow } from "./testing/pane-state-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  return () => vi.unstubAllGlobals();
});

const KEY = "agent:main:template-setup";
const created = { key: KEY, initialRun: { status: "idle" as const } };

/** A session that a template is still setting up, and what the user typed for it meanwhile. */
function start(draft: string) {
  const hello = gatewayHello([...SESSION_METHODS, ...SEND_METHODS]);
  const app = createPaneApplication({
    rows: [sessionRow({ key: KEY, status: "done" })],
    snapshot: { hello: { ...hello, auth: { ...hello.auth!, recoveryScope: "account" } } },
  });
  const composer = new CreationComposer(app.context, "main", false, () => {});
  composer.setMessage(draft);
  composer.accept(created, { initializationPending: true });
  retainCreatedComposer(app.context, KEY, composer);
  return {
    composer,
    openPage: (presented = true) => app.openPane({ sessionKey: KEY, presented }).pane,
    openDock: () =>
      app.openPane({ sessionKey: KEY, inputRegion: () => "dock", paneId: "dock" }).pane,
    claim: (region: "dock" | "page") => chatInputOwnerForContext(app.context).claim(region),
    complete: () => {
      composer.accept(created);
      app.context.chatSubmissions.notifyCreate();
    },
  };
}

// From ui/src/pages/chat/template-setup-composer.test.ts, which mounts the Solid pane.
describe("the draft of a session that a template set up", () => {
  it("goes to the region that owns the input, once the setup is done", () => {
    const setup = start("Draft during setup");
    const page = setup.openPage();
    const dock = setup.openDock();
    setup.claim("dock");
    expect(dock.composer.draft()).toBe("");
    expect(setup.composer.canRecover()).toBe(true);
    setup.complete();
    expect(dock.composer.draft()).toBe("Draft during setup");
    expect(page.composer.draft()).toBe("");
    expect(setup.composer.canAdopt()).toBe(false);
  });

  it("waits while that region is hidden", () => {
    const setup = start("Draft during setup");
    const page = setup.openPage();
    const dock = setup.openDock();
    setup.claim("dock");
    page.setPresented(false);
    dock.setPresented(false);
    setup.complete();
    expect(page.composer.draft()).toBe("");
    expect(dock.composer.draft()).toBe("");
    expect(setup.composer.canAdopt()).toBe(true);
    dock.setPresented(true);
    expect(dock.composer.draft()).toBe("Draft during setup");
    expect(page.composer.draft()).toBe("");
  });

  it("is left for the selected region when a hidden pane opens first", () => {
    const setup = start("Completed before");
    setup.complete();
    setup.claim("dock");
    const page = setup.openPage(false);
    expect(page.composer.draft()).toBe("");
    const dock = setup.openDock();
    expect(dock.composer.draft()).toBe("Completed before");
    expect(page.composer.draft()).toBe("");
  });
});
