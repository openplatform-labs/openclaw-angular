import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { type, viewQueries } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { delegateCarbonFocus, typeInto } from "../../../shared/model/testing/carbon-fields";
import type { Handlers } from "../../agents/state/testing/page-fixture";
import { eventually, METHODS, openBody, settle } from "../testing/open-body";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeAll(delegateCarbonFocus);
beforeAll(installDialogPolyfill);
beforeEach(async () => {
  sessionStorage.clear();
  await i18n.setLocale("en");
});

const START = "ollama.pull.start";
const CANCEL = "ollama.pull.cancel";
const SEARCH = "ollama.pull.search";
const PROGRESS = "plugin.ollama.pull.progress";

async function openDownload(
  handlers: Handlers = {},
  options: { methods?: string[]; scopes?: string[] } = {},
) {
  const page = await openBody({
    ...options,
    methods: options.methods ?? [...METHODS, START, CANCEL, SEARCH],
    handlers,
  });
  const section = () => viewQueries(page.get("app-model-download"));
  const input = () => section().get<HTMLInputElement>("form input");
  const servers = () => section().get("cds-radio-button-group");
  return {
    ...page,
    section,
    input,
    pull: () => section().button("Pull"),
    progress: () => section().query<HTMLProgressElement>("progress"),
    server: () => servers().getAttribute("value") ?? Object(servers()).value,
    async choose(value: string) {
      const radio = section()
        .all<HTMLElementTagNameMap["cds-radio-button"]>("cds-radio-button")
        .find((option) => option.value === value)!;
      radio.shadowRoot!.querySelector("input")!.click();
      await settle();
    },
    async name(model: string) {
      type(input(), model);
      await settle();
    },
    async start() {
      section()
        .get("form")
        .dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
      await settle();
    },
    pullId: () => String(Object(page.gateway.calls(START)[0]).pullId),
    report: async (payload: Record<string, unknown>) => {
      page.gateway.publishEvent(PROGRESS, payload);
      await settle();
    },
    reads: () => page.gateway.calls("models.list").length,
  };
}

describe("a download", () => {
  it("offers llmman first and asks for nothing before someone wants it", async () => {
    const page = await openDownload();
    expect(page.section().texts("cds-radio-button")).toEqual(["llmman", "Ollama"]);
    expect(page.server()).toBe("llmman");
    expect(page.pull().disabled).toBe(true);
    await page.name("qwen3.8");
    expect(page.pull().disabled).toBe(false);
    expect(page.gateway.calls(START)).toEqual([]);
  });

  it.each([
    ["the gateway cannot do it", { methods: METHODS }],
    ["someone may only read", { scopes: ["operator.read"] }],
  ])("is not on the page when %s", async (_reason, options) => {
    const page = await openBody(options);
    expect(page.query("app-model-download")).toBeNull();
  });

  it("shows its progress and reads the models again when it is done", async () => {
    const finished = createDeferred<unknown>();
    const page = await openDownload({ [START]: () => finished.promise });
    await page.name("gemma4:e4b");
    await page.choose("ollama");
    expect(page.server()).toBe("ollama");
    await page.start();
    expect(page.gateway.calls(START)).toEqual([
      { pullId: expect.any(String), provider: "ollama", model: "gemma4:e4b" },
    ]);
    const reads = page.reads();
    const pullId = page.pullId();
    await page.report({ pullId: "another", status: "pulling elsewhere", total: 10, completed: 9 });
    await page.report({ pullId, status: "pulling manifest" });
    expect(page.section().text()).toContain("pulling manifest");
    expect(page.progress()?.hasAttribute("value")).toBe(false);
    expect(page.progress()?.getAttribute("aria-label")).toBe("Download progress for gemma4:e4b");

    await page.report({ pullId, status: "pulling abc123", total: 2048, completed: 512 });
    await page.report({ pullId, notice: "checking signature" });
    const said = page.section().text();
    expect(said).toContain("pulling abc123");
    expect(said).toContain("512 B of 2.0 KB (25%)");
    expect(said).toContain("checking signature");
    expect(said).not.toContain("pulling elsewhere");
    expect(page.progress()?.value).toBe(25);
    expect(page.pull().disabled).toBe(true);
    expect(page.input().disabled).toBe(true);
    expect(page.reads()).toBe(reads);

    finished.resolve({ outcome: "succeeded" });
    await eventually(() =>
      expect(page.section().texts("app-inline-alert")).toEqual([
        "gemma4:e4b was pulled to Ollama. The model lists on this page are refreshed.",
      ]),
    );
    expect(page.progress()).toBeNull();
    await eventually(() => expect(page.reads()).toBeGreaterThan(reads));
  });

  it.each([
    ["the server reports", () => ({ outcome: "failed", message: "disk full" }), "disk full"],
    [
      "the request ends with",
      () => {
        throw new Error("socket closed");
      },
      "socket closed",
    ],
  ])("says what went wrong when %s a failure", async (_name, answer, reason) => {
    const page = await openDownload({ [START]: answer });
    await page.name("qwen3.8");
    const reads = page.reads();
    await page.start();
    await eventually(() =>
      expect(page.section().get("app-inline-alert").textContent).toContain(
        `Could not pull qwen3.8 (${reason}). Check that the llmman server is running`,
      ),
    );
    expect(page.pull().disabled).toBe(false);
    expect(page.reads()).toBe(reads);
  });

  it.each([
    {
      server: "llmman",
      stop: "Stop watching",
      stopping: "Stopping…",
      outcome: "detached",
      done: "Stopped watching qwen3.8. llmman may still be downloading it; check the llmman server.",
      failed: "Could not stop watching the pull: gateway busy",
    },
    {
      server: "ollama",
      stop: "Cancel",
      stopping: "Cancelling…",
      outcome: "cancelled",
      done: "Pull of qwen3.8 was cancelled.",
      failed: "Could not cancel the pull: gateway busy",
    },
  ])("from $server stops with the right words, also after a failed try", async (texts) => {
    const finished = createDeferred<unknown>();
    let refuse = true;
    const page = await openDownload({
      [START]: () => finished.promise,
      [CANCEL]: () => {
        if (refuse) {
          throw new Error("gateway busy");
        }
        return { cancelled: true };
      },
    });
    await page.choose(texts.server);
    await page.name("qwen3.8");
    await page.start();
    page.section().button(texts.stop).click();
    await eventually(() =>
      expect(page.section().get("app-inline-alert").textContent).toContain(texts.failed),
    );
    expect(page.section().button(texts.stop).disabled).toBe(false);
    refuse = false;
    page.section().button(texts.stop).click();
    await eventually(() => expect(page.section().findButton(texts.stopping)?.disabled).toBe(true));
    expect(page.gateway.calls(CANCEL).at(-1)).toEqual({ pullId: page.pullId() });
    finished.resolve({ outcome: texts.outcome });
    await eventually(() => expect(page.section().text()).toContain(texts.done));
  });
});

describe("the search for a model", () => {
  async function openSearch(answer: (params: unknown) => unknown, more: Handlers = {}) {
    const page = await openDownload({ [SEARCH]: answer, ...more });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const field = () =>
      page.section().query<HTMLElementTagNameMap["cds-search"]>("app-model-search-list cds-search");
    const elapse = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      page.fixture.detectChanges();
    };
    return {
      ...page,
      field,
      elapse,
      async query(text: string, ms = 300) {
        typeInto(field()!, text);
        await elapse(ms);
      },
      results: () => page.section().query(".model-pull-search__results"),
      searches: () => page.gateway.calls(SEARCH),
      said: () => page.text(page.get("app-model-search-list")),
    };
  }
  beforeEach(() => () => void vi.useRealTimers());

  it("waits until someone stops typing and lists where a model is from and whether it fits", async () => {
    const page = await openSearch(() => ({
      models: [
        { name: "docker.io/ai/qwen3:8B", pulls: 1_200_000, size: 5_000_000_000, fit: 16 },
        { name: "docker.io/ai/mid", fit: 70 },
        { name: "hf.co/org/model", size: 1_073_741_824, fit: 110 },
        { name: "plain-ref", size: 1_073_741_824 },
      ],
    }));
    await page.query("q", 0);
    await page.query("qw", 0);
    await page.query(" qwen ", 299);
    expect(page.searches()).toEqual([]);
    await page.elapse(1);
    expect(page.searches()).toEqual([{ provider: "llmman", query: "qwen" }]);
    const rows = page
      .section()
      .all(".model-pull-search__row")
      .map((row) =>
        [...row.querySelectorAll<HTMLElement>(":scope > span:first-child, .meta > span")].map(
          (part) => [part.textContent, part.dataset["fit"]],
        ),
      );
    expect(rows).toEqual([
      [
        ["docker.io/ai/qwen3:8B", undefined],
        ["Docker Hub · 1.2M pulls", undefined],
        ["4.7 GB, 16% of the llmman server's model memory", "ok"],
      ],
      [
        ["docker.io/ai/mid", undefined],
        ["Docker Hub", undefined],
        ["70% of the llmman server's model memory", "tight"],
      ],
      [
        ["hf.co/org/model", undefined],
        ["Hugging Face", undefined],
        ["1.0 GB, 110% of the llmman server's model memory", "high"],
      ],
      [
        ["plain-ref", undefined],
        ["", undefined],
        ["1.0 GB", undefined],
      ],
    ]);
  });

  it("ignores the answer to an older query and asks once for each newer one", async () => {
    const answers = [createDeferred<unknown>(), createDeferred<unknown>()];
    const [first, second] = answers;
    let turn = 0;
    const page = await openSearch(() => answers[turn++]!.promise);
    await page.query("qw");
    await page.query("qwen");
    await page.query("qwen3", 0);
    first!.resolve({ models: [{ name: "old-result" }] });
    await page.elapse(299);
    expect(page.searches()).toHaveLength(1);
    expect(page.said()).not.toContain("old-result");
    await page.elapse(1);
    expect(page.searches()).toHaveLength(2);
    expect(page.searches().at(-1)).toEqual({ provider: "llmman", query: "qwen3" });
    second!.resolve({ models: [{ name: "new-result" }] });
    await page.elapse(1000);
    expect(page.said()).toContain("new-result");
    expect(page.said()).not.toMatch(/Searching…|old-result/u);
    expect(page.searches()).toHaveLength(2);
  });

  it("takes no room without a result, then keeps it until the search is cleared", async () => {
    let answer: () => unknown = () => ({ models: [] });
    const page = await openSearch(() => answer());
    expect(page.results()).toBeNull();
    await page.query("zzz");
    expect(page.said()).toContain("No models found.");
    expect(page.results()).toBeNull();

    const slow = createDeferred<unknown>();
    answer = () => slow.promise;
    await page.query("one");
    expect(page.said()).toContain("Searching…");
    expect(page.results()).toBeNull();
    slow.resolve({ models: [{ name: "first-result" }] });
    await page.elapse(0);
    expect(page.results()?.textContent).toContain("first-result");

    const next = createDeferred<unknown>();
    answer = () => next.promise;
    await page.query("two");
    expect(page.results()?.textContent?.trim()).toBe("Searching…");
    next.resolve({ models: [] });
    await page.elapse(0);
    expect(page.results()?.textContent?.trim()).toBe("No models found.");
    answer = () => {
      throw new Error("Search isn't available on this llmman server.");
    };
    await page.query("gemma");
    expect(page.results()?.querySelector("[role=alert]")).not.toBeNull();
    await page.query("", 0);
    expect(page.results()).toBeNull();
  });

  it("drops an answer that arrives after the search was cleared", async () => {
    const pending = createDeferred<unknown>();
    const page = await openSearch(() => pending.promise);
    await page.query("qwen");
    await page.query("", 0);
    pending.resolve({ models: [{ name: "late-result" }] });
    await page.elapse(0);
    expect(page.said()).not.toMatch(/late-result|Searching…/u);
  });

  it("fills in the name of the chosen model and downloads nothing", async () => {
    const page = await openSearch(() => ({ models: [{ name: "docker.io/ai/qwen3:8B" }] }));
    await page.query("qwen");
    page.section().get(".model-pull-search__row").click();
    await page.elapse(0);
    expect(page.input().value).toBe("docker.io/ai/qwen3:8B");
    expect(page.gateway.calls(START)).toEqual([]);
  });

  it("asks again with the current words, but not while a model is downloaded", async () => {
    let fail = true;
    const finished = createDeferred<unknown>();
    const page = await openSearch(
      () => {
        if (fail) {
          throw new Error("llmman is not running");
        }
        return { models: [{ name: "docker.io/ai/qwen3:8B" }] };
      },
      { [START]: () => finished.promise },
    );
    const retry = () => page.section().button("Retry search");
    await page.query("qwen");
    expect(page.said()).toContain("llmman is not running");

    type(page.input(), "gemma4:e4b");
    await page.elapse(0);
    page
      .section()
      .get("form")
      .dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    await page.elapse(0);
    expect(retry().disabled).toBe(true);
    expect(page.field()!.disabled).toBe(true);
    retry().click();
    await page.elapse(1000);
    expect(page.searches()).toHaveLength(1);
    finished.resolve({ outcome: "succeeded" });
    await page.elapse(0);
    expect(retry().disabled).toBe(false);

    fail = false;
    await page.query("qwen3", 100);
    retry().click();
    await page.elapse(1000);
    expect(page.said()).toContain("docker.io/ai/qwen3:8B");
    expect(page.section().query("[role=alert]")).toBeNull();
    expect(page.searches()).toEqual([
      { provider: "llmman", query: "qwen" },
      { provider: "llmman", query: "qwen3" },
    ]);
  });

  it("belongs to llmman, and forgets its results when the server changes", async () => {
    const page = await openSearch(() => ({ models: [{ name: "kept?" }] }));
    await page.query("qwen");
    expect(page.said()).toContain("kept?");
    vi.useRealTimers();
    await page.choose("ollama");
    expect(page.field()).toBeNull();
    await page.choose("llmman");
    expect(page.field()).not.toBeNull();
    expect(page.said()).not.toContain("kept?");
  });
});

describe("the coding apps", () => {
  const app = (id: string, name: string, overrides: object = {}) => ({
    id,
    name,
    runtimeId: `acp-${id}`,
    installation: "installed",
    enabled: true,
    ...overrides,
  });
  async function openApps(list: () => unknown, options: Parameters<typeof openBody>[0] = {}) {
    const page = await openBody({
      ...options,
      handlers: { "acpx.agents.list": list, ...options.handlers },
    });
    const section = () => viewQueries(page.get(".model-providers__installed-agents"));
    const row = (id: string) => page.query(`[data-installed-agent="${id}"]`);
    return {
      ...page,
      section,
      row,
      said: (id: string) => page.text(row(id)),
      check: () => section().get<HTMLButtonElement>("app-refresh-button button"),
      toggle: (id: string) =>
        row(id)!.querySelector<HTMLElementTagNameMap["cds-toggle"]>("cds-toggle")!,
    };
  }

  it("lists what the gateway found, with what is known about it", async () => {
    const page = await openApps(() => ({
      agents: [
        app("opencode", "OpenCode"),
        app("qwen", "Qwen Code", { installation: "missing", enabled: false }),
        app("pi", "Pi", { installation: "unverified" }),
        app("kilo", "Kilo"),
      ],
    }));
    await eventually(() => expect(page.row("pi")).not.toBeNull());
    expect(page.row("qwen")).toBeNull();
    expect(page.section().text()).not.toContain("Qwen Code");
    expect(page.said("pi")).toContain("Not verified");
    expect(page.toggle("kilo").getAttribute("label-text") ?? page.said("kilo")).toContain("Kilo");
    expect(page.section().text()).not.toContain("Saving");
  });

  it("links to the instructions until one is found", async () => {
    let installation = "missing";
    const page = await openApps(() => ({
      agents: [app("opencode", "OpenCode", { installation })],
    }));
    const guide = () => page.section().query<HTMLElementTagNameMap["cds-link"]>("cds-link");
    await eventually(() =>
      expect(guide()?.href).toBe(
        "https://docs.openclaw.ai/tools/acp-agents-setup#set-up-a-coding-app",
      ),
    );
    expect(page.section().text()).toContain("OpenCode");
    installation = "installed";
    page.check().click();
    await eventually(() => expect(page.row("opencode")).not.toBeNull());
    expect(guide()).toBeNull();
  });

  it("keeps the list through a failed check, and tries again", async () => {
    const answers = [createDeferred<unknown>(), createDeferred<unknown>()];
    let turn = -1;
    const page = await openApps(() => {
      turn += 1;
      return turn === 0 ? { agents: [app("opencode", "OpenCode")] } : answers[turn - 1]!.promise;
    });
    await eventually(() => expect(page.row("opencode")).not.toBeNull());
    const row = page.row("opencode");
    const check = page.check();
    const failure = () => page.section().query("[role=alert]")?.textContent?.trim();
    expect(check.getAttribute("aria-label")).toBe("Check again");
    check.click();
    await settle();
    expect(check.getAttribute("aria-label")).toBe("Checking…");
    expect(page.row("opencode")).toBe(row);
    answers[0]!.reject(new Error("Inventory refresh failed"));
    await eventually(() =>
      expect(failure()).toBe("Couldn’t complete the request. Try again. Inventory refresh failed"),
    );
    expect(page.check()).toBe(check);
    expect(page.row("opencode")).toBe(row);
    page.section().button("Retry: Installed agents").click();
    await settle();
    expect(failure()).toBeUndefined();
    answers[1]!.resolve({ agents: [app("opencode", "OpenCode refreshed")] });
    await eventually(() => expect(page.said("opencode")).toContain("OpenCode refreshed"));
    expect(page.row("opencode")).toBe(row);
  });

  it("names the command that signs an app in", async () => {
    const page = await openApps(
      () => ({
        agents: [
          app("antigravity", "Google Antigravity", { signInCommand: "/opt/agy/agy acp --login" }),
          app("qwen", "Qwen Code"),
        ],
      }),
      {
        handlers: {
          "models.list": () => ({
            models: [],
            providerOutcomes: [
              { provider: "acp-antigravity", status: "auth-rejected" },
              { provider: "acp-qwen", status: "auth-rejected" },
            ],
          }),
        },
      },
    );
    await eventually(() => {
      expect(page.said("antigravity")).toMatch(/sign-in required/iu);
      expect(page.said("antigravity")).toContain(
        "Run /opt/agy/agy acp --login in a terminal on the computer running OpenClaw",
      );
      expect(page.said("qwen")).toContain("Open Qwen Code");
    });
  });

  it("can be read but not switched without admin rights", async () => {
    const page = await openApps(() => ({ agents: [app("opencode", "OpenCode")] }), {
      scopes: ["operator.read"],
    });
    await eventually(() => expect(page.row("opencode")).not.toBeNull());
    expect(page.toggle("opencode").disabled).toBe(true);
    expect(page.section().text()).toContain(
      "You can view Models, but only admins can change them.",
    );
    const patch = vi.spyOn(page.gateway.runtimeConfig, "patch");
    page.row("opencode")!.querySelector<HTMLElement>(".settings-row")!.click();
    await settle();
    expect(patch).not.toHaveBeenCalled();
  });

  it("asks for consent in a dialog before it switches one on", async () => {
    let enabled = false;
    const page = await openApps(() => ({ agents: [app("opencode", "OpenCode", { enabled })] }), {
      handlers: {
        "openclaw.setup.runtime.start": () => ({ done: false, status: "running" }),
        "wizard.next": (params) => {
          if (Object(params).answer) {
            enabled = true;
            return { done: true, status: "done" };
          }
          return {
            done: false,
            status: "running",
            step: {
              id: "consent",
              type: "confirm",
              title: "Installed agent permissions",
              message: "Allow this runtime to execute code?",
            },
          };
        },
      },
    });
    await eventually(() => expect(page.row("opencode")).not.toBeNull());
    expect(page.toggle("opencode").toggled).toBe(false);
    page.row("opencode")!.querySelector<HTMLElement>(".settings-row")!.click();
    await eventually(() =>
      expect(page.query("app-wizard-dialog")?.textContent).toContain(
        "Allow this runtime to execute code?",
      ),
    );
    expect(page.toggle("opencode").toggled).toBe(true);
    expect(page.said("opencode")).toContain("Saving");
    expect(enabled).toBe(false);
    const dialog = () => viewQueries(page.get("app-wizard-dialog"));
    dialog().button("Continue").click();
    await eventually(() => expect(dialog().text()).toContain("OpenCode is enabled."));
    expect(page.gateway.calls("wizard.next").at(-1)).toMatchObject({
      answer: { stepId: "consent", value: true },
    });
    dialog().button("Close").click();
    await eventually(() =>
      expect(page.query("app-wizard-dialog")?.textContent?.trim() ?? "").toBe(""),
    );
    await eventually(() => expect(page.said("opencode")).not.toContain("Saving"));
    expect(page.toggle("opencode").toggled).toBe(true);
  });
});

it("asks about no coding app and no server when the gateway knows neither", async () => {
  const page = await openBody({ methods: ["models.list", "models.authStatus", "usage.status"] });
  expect(page.query(".model-providers__installed-agents")).toBeNull();
  expect(page.query("app-model-download")).toBeNull();
  expect(page.gateway.calls("acpx.agents.list")).toEqual([]);
});
