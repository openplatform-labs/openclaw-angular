import { afterEach, describe, expect, it } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import {
  createTemplatesFixture,
  mountTemplatesPage,
  nextTurn,
  openTemplates,
  requestsOf,
} from "./testing/templates-fixture";

const chatMethods = ["templates.drafts.create", "templates.drafts.read", "chat.send"];

describe("Templates page", () => {
  it.each([
    "/templates",
    "/templates/workflow-operator",
    "/templates/packages/%40openclaw%2Fworkflow-operator",
  ])("rejects a visit to %s while Templates is switched off", async (pathname) => {
    const page = openTemplates({ templatesEnabled: false, pathname });
    flush();
    expect(page.status()).toBe("not-found");
    expect(page.page.view()).toBe("disabled");
    expect(page.ensureDisplayLoaded).not.toHaveBeenCalled();
    expect(page.catalog()).toBeNull();
    await nextTurn();
    expect(page.request.mock.calls.some(([method]) => method.startsWith("templates."))).toBe(false);
  });

  it("removes the catalog when Templates is switched off during a visit", async () => {
    const page = openTemplates();
    await waitForSettled(() => expect(page.names()).toHaveLength(1));
    page.setTemplatesEnabled(false);
    flush();
    expect(page.page.view()).toBe("disabled");
    expect(page.status()).toBe("ready");
    expect(page.catalog()).toBeNull();
  });

  it.each([true, false])(
    "waits for the configuration before it decides (Templates on: %s)",
    async (enabled) => {
      const fixture = createTemplatesFixture({ configLoaded: false });
      const config = createDeferredCore<undefined>();
      fixture.ensureDisplayLoaded.mockReturnValue(config.promise);
      const page = mountTemplatesPage(fixture.context);
      flush();
      expect(page.status()).toBe("pending");
      expect(page.page.view()).toBe("loading");
      fixture.setTemplatesEnabled(enabled);
      config.resolve(undefined);
      await waitForSettled(() => expect(page.status()).toBe(enabled ? "ready" : "not-found"));
      expect(page.page.view()).toBe(enabled ? "catalog" : "disabled");
      expect(fixture.ensureDisplayLoaded).toHaveBeenCalledOnce();
      if (!enabled) {
        expect(requestsOf(fixture.request, "templates.catalog.search")).toHaveLength(0);
      }
    },
  );

  it("keeps waiting when the gateway has no configuration yet", async () => {
    const fixture = createTemplatesFixture({ configLoaded: false });
    const page = mountTemplatesPage(fixture.context);
    await waitForSettled(() => expect(page.status()).toBe("ready"));
    expect(page.page.view()).toBe("loading");
    fixture.setTemplatesEnabled(true);
    flush();
    expect(page.page.view()).toBe("catalog");
  });

  it("reports a failed configuration read and repeats it on request", async () => {
    const fixture = createTemplatesFixture({ configLoaded: false });
    fixture.ensureDisplayLoaded.mockRejectedValueOnce(new Error("Config unavailable"));
    const page = mountTemplatesPage(fixture.context);
    await waitForSettled(() => expect(page.status()).toBe("error"));
    fixture.setTemplatesEnabled(true);
    page.reload();
    await waitForSettled(() => expect(page.status()).toBe("ready"));
    expect(fixture.ensureDisplayLoaded).toHaveBeenCalledTimes(2);
  });

  it("reads the package and version from the address", () => {
    const page = openTemplates({
      pathname: "/templates/packages/%40openclaw%2Fworkflow-operator",
      search: "?version=1.2.0",
    });
    expect(page.page.target()).toEqual({
      packageName: "@openclaw/workflow-operator",
      version: "1.2.0",
    });
    page.openCatalog();
    expect(page.page.target()).toBeNull();
  });

  it("opens a draft from the address once, and only when connected", async () => {
    const drafts = createTemplatesFixture({ search: "?draft=draft-1&agent=harbor" });
    const { client } = drafts.context.gateway.snapshot;
    drafts.publish({ client: null, phase: "reconnecting" });
    const waiting = mountTemplatesPage(drafts.context);
    flush();
    expect(waiting.page.view()).toBe("catalog");
    expect(drafts.navigate).not.toHaveBeenCalled();
    drafts.publish({ client, phase: "connected" });
    flush();
    flush();
    expect(waiting.page.view()).toBe("opening-draft");
    expect(drafts.navigate).toHaveBeenCalledExactlyOnceWith(
      "chat",
      expect.objectContaining({ pathname: expect.stringContaining("/chat/harbor") }),
    );
  });

  it("starts a new draft for the agent in the address", async () => {
    const fixture = createTemplatesFixture({ search: "?create=harbor" });
    const original = fixture.request.getMockImplementation()!;
    fixture.request.mockImplementation((method, params, options) =>
      method === "templates.drafts.create"
        ? { draftId: "draft-2", prompt: "Create a template" }
        : method === "chat.send"
          ? { status: "started" }
          : chatMethods.includes(method)
            ? new Promise(() => {})
            : original(method, params, options),
    );
    mountTemplatesPage(fixture.context);
    await waitForSettled(() => expect(fixture.navigate).toHaveBeenCalledOnce());
    expect(requestsOf(fixture.request, "templates.drafts.create")).toEqual([
      ["templates.drafts.create", { agentId: "harbor" }],
    ]);
    expect(requestsOf(fixture.request, "chat.send")).toHaveLength(1);
  });
});

afterEach(() => {
  document.body.replaceChildren();
});
