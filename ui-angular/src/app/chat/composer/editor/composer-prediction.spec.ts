import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";
import { gatewayEventFrame } from "@ui/test-helpers/gateway-frames.test-support.ts";
import { expect, it, vi } from "vitest";
import { createEditorPage } from "./testing/editor-page";

const suggestion = "Show me the smaller implementation first.";
const client = (request: unknown) => ({ request }) as unknown as GatewayBrowserClient;

/** Port of ui/src/pages/chat/chat-composer-prediction.test.tsx. */
function setup({ pending = false, runActive = false, sessionKey = "main" } = {}) {
  const response = Promise.withResolvers<{ text: string | null }>();
  let listener: ((event: GatewayEventFrame) => void) | undefined;
  const subscribeEvents = (next: (event: GatewayEventFrame) => void) => {
    listener = next;
    return () => {
      listener = undefined;
    };
  };
  const request = vi.fn(
    (_method: string, _params?: unknown, _options?: { signal?: AbortSignal }) =>
      pending ? response.promise : Promise.resolve({ text: suggestion }),
  );
  const predictions = { enabled: true, active: true, gateway: { subscribeEvents } };
  const page = createEditorPage({
    props: {
      runActive,
      sessionKey,
      currentSessionId: "session-a",
      gatewayClient: client(request),
      composerPredictions: predictions,
    },
  });
  const prediction = () => page.root.querySelector(".agent-chat__composer-prediction");
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    page.settle();
  };
  const finish = (runId = "run-a", eventSessionKey = sessionKey) => {
    listener?.(gatewayEventFrame("chat", { sessionKey: eventSessionKey, runId, state: "final" }));
    page.settle();
  };
  return {
    ...page,
    predictions,
    prediction,
    finish,
    settleAll: settle,
    subscribed: () => listener !== undefined,
    requests: () => request.mock.calls,
    show: async () => {
      finish();
      await settle();
      expect(prediction()?.textContent).toContain(suggestion);
    },
    answer: async () => {
      response.resolve({ text: suggestion });
      await settle();
    },
  };
}

type Page = ReturnType<typeof setup>;
const changes = {
  disabled: (page) => page.patch({ composerPredictions: { ...page.predictions, enabled: false } }),
  hidden: (page) => page.patch({ composerPredictions: { ...page.predictions, active: false } }),
  "read-only": (page) => page.patch({ canSend: false }),
  draft: (page) => page.fill("Existing draft"),
  attachment: (page) => {
    page.composer.setAttachments([{ id: "a", mimeType: "image/png" }]);
    page.settle();
  },
  session: (page) => page.patch({ currentSessionId: "session-b" }),
  client: (page) => page.patch({ gatewayClient: client(vi.fn()) }),
  run: (page) => page.patch({ runActive: true }),
} satisfies Record<string, (page: Page) => void>;

it("accepts with Tab only when idle, without sending", async () => {
  const page = setup({ runActive: true });
  page.finish();
  expect(page.requests()).toHaveLength(0);
  page.patch({ runActive: false });
  await page.settleAll();
  expect(page.prediction()?.textContent).toContain(suggestion);
  expect(page.root.querySelector("[data-prediction]")).not.toBeNull();
  expect(page.placeholder()).toBe("");
  page.key("Enter");
  expect(page.onSend).not.toHaveBeenCalled();
  page.key("Tab", { shiftKey: true });
  expect(page.composer.draft()).toBe("");
  expect(page.key("Tab").defaultPrevented).toBe(true);
  expect(page.composer.draft()).toBe(suggestion);
  expect(page.textarea().value).toBe(suggestion);
  expect(page.prediction()).toBeNull();
  page.finish();
  expect(page.requests()).toHaveLength(1);
});

it.each(["Escape", "typing", "new run"])("dismisses with %s without accepting", async (action) => {
  const page = setup();
  await page.show();
  if (action === "Escape") {
    page.key("Escape");
  } else if (action === "typing") {
    page.fill("My own question");
  } else {
    changes.run(page);
    page.settle();
    expect(page.prediction()).toBeNull();
    page.key("Tab");
  }
  expect(page.prediction()).toBeNull();
  expect(page.composer.draft()).toBe(action === "typing" ? "My own question" : "");
});

it.each(["disabled", "hidden", "read-only", "draft", "attachment"] as const)(
  "does not predict in a %s composer",
  async (kind) => {
    const page = setup();
    changes[kind](page);
    page.finish();
    await page.settleAll();
    expect(page.requests()).toHaveLength(0);
  },
);

it.each(["session", "client", "draft", "disabled", "run"] as const)(
  "drops an answer that arrives after the %s changed",
  async (kind) => {
    const page = setup({ pending: true });
    page.finish();
    expect(page.requests()).toHaveLength(1);
    changes[kind](page);
    await page.answer();
    expect(page.prediction()).toBeNull();
  },
);

it("does not predict in a hidden document", async () => {
  const page = setup();
  await page.show();
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  try {
    document.dispatchEvent(new Event("visibilitychange"));
    page.settle();
    expect(page.prediction()).toBeNull();
  } finally {
    hidden.mockRestore();
  }
});

it("ends the request and the subscription with the composer", async () => {
  const page = setup({ pending: true });
  page.finish();
  const signal = page.requests()[0]?.[2]?.signal;
  expect(signal?.aborted).toBe(false);
  page.close();
  expect(signal?.aborted).toBe(true);
  expect(page.subscribed()).toBe(false);
});

it("ignores the end of a run in another Matrix conversation", async () => {
  const sessionKey = "agent:main:matrix:direct:@alice:example.org:thread:$Ab";
  const page = setup({ sessionKey });
  page.finish("foreign-run", sessionKey.replace("$Ab", "$ab"));
  expect(page.requests()).toHaveLength(0);
  page.finish("own-run");
  await page.settleAll();
  expect(page.prediction()?.textContent).toContain(suggestion);
  expect(page.requests()).toHaveLength(1);
});
