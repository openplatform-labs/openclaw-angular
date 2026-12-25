import { i18n } from "@ui/i18n/index.ts";
import type { SetupAutoResult } from "@ui/pages/custodian/custodian-auto-setup.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { beforeEach, expect, it, type Mock, onTestFinished, vi } from "vitest";
import { prepareJsdomForComposer } from "../../../chat/composer/shell/testing/composer-page";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { createPageContext, mountPage } from "../page/testing/custodian-page";
import { chatReply } from "../surface/testing/custodian-fixture";
import { CustodianSurface } from "./custodian-surface";

/** Port of the views in ui/src/pages/custodian/custodian-auto-setup.test.ts. */

prepareJsdomForCarbon();
prepareJsdomForComposer();
beforeEach(async () => {
  vi.spyOn(window, "open").mockReturnValue(null);
  await i18n.setLocale("en");
});

const candidate = (kind: string, label: string, modelRef: string) => ({
  kind,
  label,
  modelRef,
  detail: "Available",
});
const selected = candidate("codex", "ChatGPT", "openai/gpt-5.5");
const alternative = candidate("ollama", "Local model", "ollama/qwen3");
const result = (status: SetupAutoResult["status"] = "activated"): SetupAutoResult => ({
  status,
  selected,
  alternatives: [alternative],
  attempts: [],
  installedPlugins: [],
});
const unavailable = (patch: Partial<SetupAutoResult> = {}): SetupAutoResult => ({
  status: "unavailable",
  alternatives: [],
  attempts: [],
  installedPlugins: [],
  ...patch,
});
const needsSignIn = () =>
  unavailable({
    status: "needs-sign-in",
    installedPlugins: ["codex"],
    signIn: { authOptionId: "codex-sign-in", label: "ChatGPT" },
  });

type Handler = (params?: { answer?: unknown }) => unknown;
const setupRequest = (auto: () => unknown, handlers: Record<string, Handler> = {}) =>
  vi.fn(async (method: string, params?: { answer?: unknown }) => {
    const handler = handlers[method];
    if (method === "openclaw.setup.auto") {
      return auto();
    }
    return handler
      ? handler(params)
      : method === "openclaw.chat.history"
        ? { turns: [] }
        : chatReply("Welcome.");
  });

async function mountSetup(
  request: Mock,
  options: Parameters<typeof mountPage>[1] = {},
  component?: Parameters<typeof mountPage>[2],
) {
  const harness = createPageContext(
    request,
    ["chat", "setup.auto", "setup.activate", "setup.auth.start"].map((name) => `openclaw.${name}`),
    {
      agentsList: { defaultId: "main", mainKey: "main", scope: "global", agents: [{ id: "main" }] },
    },
  );
  const page = await mountPage(harness.context, options, component);
  return { ...harness, page };
}

const PROGRESS = ".custodian-setup__progress";
const callsOf = (request: Mock, method: string) =>
  request.mock.calls.filter(([name]) => name === method);

it.each([true, false])("says what is being connected and what became of it (%s)", async (ok) => {
  const setup = Promise.withResolvers<SetupAutoResult>();
  const activation = Promise.withResolvers<{ ok: boolean; error?: string }>();
  const request = setupRequest(() => setup.promise, {
    "openclaw.setup.activate": () => activation.promise,
  });
  const { page } = await mountSetup(request);
  expect(page.text()).toContain("Connecting your AI");
  expect(page.get(PROGRESS).getAttribute("role")).toBe("status");
  setup.resolve(result(ok ? "configured" : "activated"));
  await page.settle();
  expect(page.text()).toContain("Using ChatGPT (openai/gpt-5.5) on gateway.test");
  expect(page.text()).toContain("Welcome.");

  const other = page.button("Local model");
  other.click();
  other.click();
  await page.settle();
  expect(page.find(PROGRESS)).not.toBeNull();
  expect(callsOf(request, "openclaw.setup.activate")).toHaveLength(1);
  // Without a welcome to show, the surface draws the card at its other place.
  expect(page.button("Local model").disabled).toBe(true);
  activation.resolve(ok ? { ok } : { ok, error: "Local model is offline" });
  await page.settle();
  expect(page.text()).toContain(
    ok ? "Using Local model (ollama/qwen3) on gateway.test" : "Using ChatGPT",
  );
  expect(page.find(PROGRESS)).toBeNull();
  if (!ok) {
    expect(page.text(page.get('[role="alert"]'))).toContain("Local model is offline");
  }
});

it("follows a replacement store, and not the end of what the old one did", async () => {
  const activation = Promise.withResolvers<{ ok: boolean; error: string }>();
  const { page } = await mountSetup(
    setupRequest(() => result(), { "openclaw.setup.activate": () => activation.promise }),
  );
  await page.click(page.button("Local model"));
  const previous = page.store;
  expect(previous.autoSetup.pending).toBe(true);
  await page.set({ store: new CustodianSessionStore() });
  expect(page.text()).toContain("Using ChatGPT");
  expect(page.find(PROGRESS)).toBeNull();
  expect(page.button("Local model").disabled).toBe(false);
  activation.resolve({ ok: false, error: "Retired activation failed" });
  previous.autoSetup.dismiss();
  await page.settle();
  expect(page.find(".custodian-setup")).not.toBeNull();
  expect(page.text()).not.toContain("Retired activation failed");
});

it("connects another model from the panel, which has no page around it", async () => {
  const request = setupRequest(() => result(), {
    "openclaw.setup.activate": () => ({ ok: true, modelRef: alternative.modelRef }),
  });
  const { page } = await mountSetup(request, { compact: true }, CustodianSurface);
  expect(page.find(".custodian-surface--panel")).not.toBeNull();
  await page.click(page.button("Local model"));
  expect(page.text()).toContain("Using Local model");
  expect(request).toHaveBeenCalledWith(
    "openclaw.setup.activate",
    { kind: "ollama" },
    { timeoutMs: null },
  );
});

it("signs in and connects the model then", async () => {
  let autoCalls = 0;
  const request = setupRequest(() => (autoCalls++ ? result() : needsSignIn()), {
    "openclaw.setup.auth.start": () => ({ sessionId: "auth-session", done: false }),
    "wizard.next": (params) =>
      params?.answer
        ? { done: true, status: "done" }
        : { done: false, step: { id: "confirm", type: "confirm", message: "Finish signing in?" } },
  });
  const { page } = await mountSetup(request);
  expect(callsOf(request, "openclaw.chat")).toHaveLength(0);
  await page.click(page.button("Sign in with ChatGPT"));
  await waitForSettled(() => expect(page.text()).toContain("Finish signing in?"));
  await page.click(page.button("Yes"));
  await waitForSettled(() => expect(page.text()).toContain("Using ChatGPT"));
  expect(autoCalls).toBe(2);
  expect(page.text()).toContain("Welcome.");
});

it("explains a sign-in that the gateway cancelled", async () => {
  const { page } = await mountSetup(
    setupRequest(needsSignIn, {
      "openclaw.setup.auth.start": () => ({ sessionId: "auth-session", done: false }),
      "wizard.next": () => ({ done: true, status: "cancelled", error: "cancelled" }),
    }),
  );
  await page.click(page.button("Sign in with ChatGPT"));
  await waitForSettled(() =>
    expect(page.text(page.find('.custodian-setup [role="alert"]'))).toBe("Sign-in canceled"),
  );
});

it("can cancel while an answer is on its way, and goes on when the gateway refuses", async () => {
  const answer = Promise.withResolvers<unknown>();
  const cancellation = Promise.withResolvers<unknown>();
  const confirm = (id: string, message: string) => ({
    done: false,
    step: { id, type: "confirm", message },
  });
  const { page } = await mountSetup(
    setupRequest(needsSignIn, {
      "openclaw.setup.auth.start": () => ({ done: false }),
      "wizard.next": (params) => (params?.answer ? answer.promise : confirm("one", "Continue?")),
      "wizard.cancel": () => cancellation.promise,
    }),
  );
  await page.click(page.button("Sign in with ChatGPT"));
  await waitForSettled(() => expect(page.text()).toContain("Continue?"));
  await page.click(page.button("Yes"));
  expect(page.button("Yes").disabled).toBe(true);
  expect(page.button("Cancel").disabled).toBe(false);
  await page.click(page.button("Cancel"));
  expect(page.button("Cancel").disabled).toBe(true);
  cancellation.resolve({ status: "running" });
  await waitForSettled(() => expect(page.button("Cancel").disabled).toBe(false));
  answer.resolve(confirm("two", "Ready now?"));
  await waitForSettled(() => expect(page.text()).toContain("Ready now?"));
  expect(page.button("Yes").disabled).toBe(false);
});

it("uses the setup of the native app where there is one", async () => {
  const native = { openAiSetup: vi.fn(), openGateways: vi.fn(), reviewPermissions: vi.fn() };
  window["__OPENCLAW_NATIVE_SETUP__"] = native;
  onTestFinished(() => void delete window["__OPENCLAW_NATIVE_SETUP__"]);
  const { page } = await mountSetup(vi.fn(async () => unavailable()));
  for (const name of ["Open AI setup", "Use a different Gateway", "Review permissions"]) {
    page.button(name).click();
  }
  for (const open of Object.values(native)) {
    expect(open).toHaveBeenCalledOnce();
  }
  expect(page.text()).not.toContain("openclaw onboard");
});

it("names the attempts and the command where nothing could be connected", async () => {
  const { page } = await mountSetup(
    vi.fn(async () =>
      unavailable({ attempts: [{ kind: "codex", label: "ChatGPT", error: "No plugin" }] }),
    ),
  );
  expect(page.text(page.get(".custodian-setup__attempts"))).toBe("ChatGPT: No plugin");
  expect(page.text()).toContain("openclaw onboard");
  expect(page.text()).toContain("only connect tools you trust");
});

it("tries again after a failed request, and greets nobody before", async () => {
  const request = setupRequest(() => {
    throw new Error("Gateway lost its connection");
  });
  const { page } = await mountSetup(request);
  expect(page.text(page.get('[role="alert"]'))).toContain("Gateway lost its connection");
  expect(request).toHaveBeenCalledOnce();
  await page.click(page.button("Retry"));
  expect(request).toHaveBeenCalledTimes(2);
});

it("stays dismissed in the next conversation", async () => {
  vi.stubGlobal("localStorage", createStorageMock());
  onTestFinished(() => void vi.unstubAllGlobals());
  const request = setupRequest(() => result());
  const { page, context } = await mountSetup(request);
  await page.click(page.button("Dismiss"));
  expect(page.find(".custodian-setup")).toBeNull();
  page.destroy();
  const next = await mountPage(context);
  expect(next.find(".custodian-setup")).toBeNull();
  expect(next.text()).toContain("Welcome.");
});
