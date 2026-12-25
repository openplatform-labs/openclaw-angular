import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { loadModelProvidersRouteData } from "./state/route";
import { eventually, HANDLERS, openBody, settle } from "./testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const withKey = () => ({
  ...Object(HANDLERS["models.authStatus"]!({})),
  providers: [
    {
      provider: "openai",
      displayName: "OpenAI",
      status: "static",
      profiles: [],
      apiKey: { source: "env", envVar: "EXAMPLE_API_KEY" },
    },
  ],
});

/** Holds back the next change that waits for the config of the gateway. */
function holdNextMutation(page: Awaited<ReturnType<typeof openBody>>) {
  const { runtimeConfig } = page.gateway;
  const gate = createDeferred<void>();
  const run = runtimeConfig.runExternalMutation.bind(runtimeConfig);
  const spy = vi
    .spyOn(runtimeConfig, "runExternalMutation")
    .mockImplementationOnce(async (...mutation) => {
      await gate.promise;
      return run(...mutation);
    });
  return { release: () => gate.resolve(), done: () => spy.mock.results[0]!.value };
}

/** What the router does before the page is there: it reads the agents and then their accounts. */
async function load(page: Awaited<ReturnType<typeof openBody>>) {
  const data = await loadModelProvidersRouteData(page.gateway.context, {
    location: { pathname: "/settings/model-providers", search: "", hash: "" },
    signal: new AbortController().signal,
    shouldRun: () => true,
  });
  page.page.setRoute(data, false);
}

describe("another agent", () => {
  it("does not get the key that was still waiting for the first one", async () => {
    const page = await openBody({ handlers: { "models.authStatus": withKey } });
    const held = holdNextMutation(page);
    page.page.view().onOpenKeyEditor("openai");
    page.page.view().onKeyDraftChange("made-up-value-main");
    page.page.view().onSaveKey("openai", "openai");
    await settle();
    page.gateway.select("writer");
    await eventually(() => expect(page.page.view().credentialAgentLabel).toBe("Writer"));
    page.page.view().onOpenKeyEditor("openai");
    page.page.view().onKeyDraftChange("made-up-value-writer");
    held.release();
    await held.done();
    await settle();
    expect(page.gateway.calls("models.authSetApiKey")).toEqual([]);
    expect(page.page.view()).toMatchObject({
      keyEditorProvider: "openai",
      keyDraft: "made-up-value-writer",
      busy: {},
    });
    expect(page.page.view().messages["openai"]).toBeUndefined();
  });

  it("ends a check that has more credentials to ask, also after coming back", async () => {
    const first = createDeferred<unknown>();
    const page = await openBody({
      handlers: { "models.authStatus": withKey, "models.probe": () => first.promise },
    });
    page.page.view().onProbe("openai", "OpenAI", ["openai", "openai-codex"]);
    await eventually(() =>
      expect(page.gateway.calls("models.probe")).toEqual([{ provider: "openai", agentId: "main" }]),
    );
    for (const [id, name] of [
      ["writer", "Writer"],
      ["main", "Main"],
    ] as const) {
      page.gateway.select(id);
      await eventually(() => expect(page.page.view().credentialAgentLabel).toBe(name));
    }
    first.resolve({ provider: "openai", status: "ok", results: [] });
    await settle();
    expect(page.gateway.calls("models.probe")).toHaveLength(1);
    expect(page.page.view()).toMatchObject({ probeResults: {}, busy: {} });
  });

  it("does not stop a default that is saved for all agents", async () => {
    const page = await openBody({ handlers: { "models.authStatus": withKey } });
    const { runtimeConfig } = page.gateway;
    const gate = createDeferred<void>();
    const ensureLoaded = runtimeConfig.ensureLoaded.bind(runtimeConfig);
    const patches: string[] = [];
    page.gateway.handlers["config.patch"] = (params) => {
      patches.push(String(Object(params).raw));
      return { ok: true, hash: `hash-${patches.length + 1}`, config: {} };
    };
    const waiting = vi.spyOn(runtimeConfig, "ensureLoaded").mockImplementationOnce(async () => {
      await gate.promise;
      return ensureLoaded();
    });
    page.page.view().onPrimaryChange("openai/cedar");
    await eventually(() => expect(waiting).toHaveBeenCalled());
    page.gateway.select("writer");
    await eventually(() => expect(page.page.view().credentialAgentLabel).toBe("Writer"));
    expect(page.page.view().defaultModels.primary).toBe("openai/cedar");
    gate.resolve();
    await eventually(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toContain("openai/cedar");
    expect(page.page.view().messages["defaults"]?.kind).not.toBe("error");
  });
});

describe("the list of agents", () => {
  it("is asked for again only by hand after it failed", async () => {
    let fails = true;
    const page = await openBody({
      loaded: false,
      handlers: {
        "agents.list": () => {
          if (fails) throw new Error("Agent roster unavailable");
          return {
            defaultId: "main",
            mainKey: "main",
            scope: "per-sender",
            agents: [{ id: "main" }],
          };
        },
      },
    });
    await load(page);
    await settle();
    expect(page.text()).toContain("Agent roster unavailable");
    const reads = page.gateway.calls("agents.list").length;
    await settle();
    expect(page.gateway.calls("agents.list")).toHaveLength(reads);
    fails = false;
    page.button("Refresh").click();
    await eventually(() => expect(page.text()).not.toContain("Agent roster unavailable"));
    expect(page.gateway.calls("agents.list")).toHaveLength(reads + 1);
    await eventually(() => expect(page.query('[data-provider-id="openai"]')).not.toBeNull());
  });

  it("without an own agent leaves only the defaults", async () => {
    const page = await openBody({
      loaded: false,
      config: { agents: { defaults: { thinkingDefault: "low" } } },
      handlers: {
        "agents.list": () => ({
          defaultId: "main",
          mainKey: "main",
          scope: "per-sender",
          agents: [{ id: "main", kind: "system" }],
        }),
      },
    });
    await load(page);
    await eventually(() => expect(page.text()).toContain("No agents"));
    expect(page.query("app-settings-skeleton")).toBeNull();
    expect(page.query("app-model-settings-rows")).not.toBeNull();
    expect(
      page.gateway.request.mock.calls.map(([method]) => method).filter((m) => /^models\./u.test(m)),
    ).toEqual([]);
  });
});
