import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { onTestFinished, vi } from "vitest";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import {
  createTalkGateway,
  pass,
  renderTalkDevice,
  type WakeWordsRequest,
} from "./testing/talk-device-fixture";
import { WakeWordsEditor } from "./wake-words-editor";

const LOAD_FAILED = "Couldn’t load trigger words. Try again.";
const SAVE_FAILED =
  "OpenClaw couldn’t confirm the save, but your trigger word edits are still here. Edit the trigger words to save again.";
const DISCONNECTED =
  "Trigger words have not been saved. Your edits are retained. Reconnect to this Gateway, then retry.";
const REFUSED = new GatewayRequestError({
  code: "INVALID_REQUEST",
  message: "Access denied. Authorization: Basic dXNlcjpzdXBlcnNlY3JldHBhc3N3b3Jk",
});

type Gateway = ReturnType<typeof createTalkGateway>;

// A message without a host waits for the next one, which would be the one of another test.
let toasts: ReturnType<typeof installToasts>;
beforeEach(() => {
  toasts = installToasts();
});

function show({ gateway }: Gateway) {
  const page = renderTalkDevice(WakeWordsEditor, { gateway });
  const field = () => page.element.querySelector("cds-textarea");
  const alert = () => page.element.querySelector<HTMLElement>('[role="alert"]');
  return {
    ...page,
    field,
    alert,
    retry: () => alert()?.querySelector("button"),
    status: () => page.status("Trigger words"),
    type(value: string) {
      const element = field()!;
      element.value = value;
      element.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
      flush();
    },
  };
}

/** An editor with the words "openclaw", in faked time. `save` answers the changes. */
async function openEditor(
  save: (index: number) => unknown,
  load: () => readonly string[] = () => ["openclaw"],
) {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  let saves = 0;
  const request = vi.fn<WakeWordsRequest>(async (method) =>
    method === "voicewake.get" ? { triggers: load() } : save((saves += 1)),
  );
  const gateway = createTalkGateway(request);
  const page = show(gateway);
  await pass();
  expect(page.field()?.value).toBe("openclaw");
  return {
    ...page,
    gateway,
    request,
    /** What was sent, newest last. */
    sent: () =>
      request.mock.calls
        .filter(([method]) => method === "voicewake.set")
        .map(([, params]) => params["triggers"]),
  };
}

describe("reading the wake words", () => {
  it("says when the connection has none, and asks again for a new one", async () => {
    const request = vi.fn<WakeWordsRequest>(async () => ({ triggers: ["paper comet"] }));
    const gateway = createTalkGateway(request);
    const page = show(gateway);
    expect([page.field()?.disabled, page.field()?.getAttribute("aria-busy")]).toEqual([
      true,
      "true",
    ]);
    await waitForSettled(() => expect(page.field()?.value).toBe("paper comet"));
    expect([page.field()?.disabled, page.field()?.hasAttribute("aria-busy")]).toEqual([
      false,
      false,
    ]);
    gateway.setConnected(false);
    expect(page.row("Trigger words").textContent).toContain(
      "Trigger words aren’t available with this connection.",
    );
    expect(page.field()).toBeNull();
    expect(request).toHaveBeenCalledExactlyOnceWith("voicewake.get", {});
    gateway.setConnected(true);
    await waitForSettled(() => expect(page.field()?.value).toBe("paper comet"));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("asks nothing without a connection", () => {
    const page = show(createTalkGateway());
    expect(page.element.textContent).toContain("aren’t available with this connection");
  });

  it.each(["retry", "replacement"])("keeps an answer to its own request on %s", async (mode) => {
    const pending = Promise.withResolvers<unknown>();
    const request = vi
      .fn<WakeWordsRequest>()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ triggers: ["new trigger"] });
    const gateway = createTalkGateway(request);
    const page = show(gateway);
    if (mode === "retry") {
      pending.reject(new TypeError("Cannot read properties of undefined"));
      await waitForSettled(() => expect(page.alert()?.textContent).toContain(LOAD_FAILED));
      expect(page.alert()?.textContent).not.toContain("Cannot read");
      page.retry()!.click();
    } else {
      gateway.setConnected(false);
      gateway.setConnected(true, "wss://replacement-gateway.example.test");
      pending.reject(new Error("retired Gateway read"));
    }
    await waitForSettled(() => expect(page.field()?.value).toBe("new trigger"));
    expect(page.field()?.disabled).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
    expect([page.alert(), toasts()]).toEqual([null, []]);
  });

  it("retries once at a time, keeps the button, and allows another try", async () => {
    const second = Promise.withResolvers<unknown>();
    const request = vi
      .fn<WakeWordsRequest>()
      .mockRejectedValueOnce(new Error("initial read failed"))
      .mockReturnValueOnce(second.promise)
      .mockResolvedValue({ triggers: ["paper comet"] });
    const page = show(createTalkGateway(request));
    await waitForSettled(() => expect(page.retry()).toBeTruthy());
    const retry = page.retry()!;
    retry.focus();
    retry.click();
    flush();
    retry.click();
    expect(request).toHaveBeenCalledTimes(2);
    expect(page.retry()).toBe(retry);
    expect(retry.getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(retry);
    second.reject(new GatewayRequestError({ code: "UNAVAILABLE", message: "Try later" }));
    await waitForSettled(() => expect(page.alert()?.textContent).toContain("Try later"));
    expect(page.retry()?.hasAttribute("aria-busy")).toBe(false);

    const focus = vi.spyOn(page.field()!, "focus");
    retry.click();
    await waitForSettled(() => expect(page.field()?.value).toBe("paper comet"));
    expect(page.alert()).toBeNull();
    expect(focus).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it.each(["success", "failure"])("ignores a retry of the gateway before, %s", async (outcome) => {
    const retired = Promise.withResolvers<unknown>();
    const request = vi
      .fn<WakeWordsRequest>()
      .mockRejectedValueOnce(new Error("initial read failed"))
      .mockReturnValueOnce(retired.promise)
      .mockResolvedValueOnce({ triggers: ["replacement gateway phrase"] });
    const gateway = createTalkGateway(request);
    const page = show(gateway);
    await waitForSettled(() => expect(page.retry()).toBeTruthy());
    page.retry()!.click();
    gateway.setConnected(true, "wss://replacement-gateway.example.test");
    await waitForSettled(() => expect(page.field()?.value).toBe("replacement gateway phrase"));
    if (outcome === "failure") {
      retired.reject(new Error("retired Gateway read failed"));
    } else {
      retired.resolve({ triggers: ["retired gateway phrase"] });
    }
    await new Promise((resolve) => setTimeout(resolve));
    flush();
    expect(page.field()?.value).toBe("replacement gateway phrase");
    expect(page.alert()).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("hides secrets in the reason of the gateway", async () => {
    const page = show(createTalkGateway(vi.fn<WakeWordsRequest>().mockRejectedValue(REFUSED)));
    await waitForSettled(() =>
      expect(page.alert()?.textContent).toContain(
        `${LOAD_FAILED} Access denied. Authorization: [redacted]`,
      ),
    );
    expect(page.alert()?.textContent).not.toContain("dXNl");
  });
});

describe("saving the wake words", () => {
  it("waits for the end of the typing, and says how it went", async () => {
    const page = await openEditor(() => ({ triggers: ["hello", "computer"] }));
    expect(page.status()).toBe("saved");
    page.type("hello\ncomputer\n");
    expect(page.status()).toBe("saving");
    await pass(399);
    expect(page.sent()).toEqual([]);
    await pass(1);
    expect(page.sent()).toEqual([["hello", "computer", ""]]);
    expect([page.field()?.value, page.status()]).toEqual(["hello\ncomputer", "saved"]);
  });

  it("hides secrets in the reason of the gateway, and does not try again alone", async () => {
    const page = await openEditor(() => Promise.reject(REFUSED));
    page.type("hello");
    await pass(400);
    const message =
      "Couldn’t save trigger words. Try again. Access denied. Authorization: [redacted]";
    expect(toasts()).toMatchObject([{ severity: "error", message }]);
    expect(page.alert()?.textContent).toContain(message);
    expect([page.field()?.value, page.status()]).toEqual(["hello", undefined]);
    await pass(10_000);
    expect(page.sent()).toHaveLength(1);
  });

  it("keeps words that were not confirmed, and goes on with the typing", async () => {
    const page = await openEditor((index) =>
      index === 1
        ? Promise.reject(new Error("gateway request timed out"))
        : { triggers: ["new phrase"] },
    );
    const field = page.field();
    page.type("hello");
    await pass(400);
    expect(toasts()).toMatchObject([{ severity: "error", message: SAVE_FAILED }]);
    expect(page.alert()?.textContent).toContain(SAVE_FAILED);
    expect([field?.value, field?.disabled]).toEqual(["hello", false]);
    page.type("new phrase");
    expect(page.alert()).toBeNull();
    await pass(400);
    expect(page.sent()).toEqual([["hello"], ["new phrase"]]);
    expect(page.status()).toBe("saved");
    expect(page.field()).toBe(field);
  });

  it("sends one request at a time, and forgets the failure of an older one", async () => {
    const first = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<unknown>();
    const page = await openEditor((index) => (index === 1 ? first.promise : second.promise));
    page.type("first phrase");
    await pass(400);
    expect(page.field()?.disabled).toBe(false);
    page.type("second phrase");
    await pass(400);
    expect(page.sent()).toEqual([["first phrase"]]);
    first.reject(new Error("Older edit failed"));
    await pass();
    expect([page.field()?.value, page.alert(), page.status()]).toEqual([
      "second phrase",
      null,
      "saving",
    ]);
    expect(page.sent()).toEqual([["first phrase"], ["second phrase"]]);
    second.resolve({ triggers: ["second phrase"] });
    await pass();
    expect([page.field()?.value, page.status()]).toEqual(["second phrase", "saved"]);
  });

  it("retries with the button", async () => {
    const page = await openEditor((index) =>
      index === 1 ? Promise.reject(new Error("no")) : { triggers: ["hello"] },
    );
    page.type("hello");
    await pass(400);
    const focus = vi.spyOn(page.field()!, "focus");
    page.retry()!.focus();
    page.retry()!.click();
    await pass();
    expect(page.sent()).toEqual([["hello"], ["hello"]]);
    expect([page.alert(), page.status()]).toEqual([null, "saved"]);
    expect(focus).toHaveBeenCalledOnce();
  });
});

describe("leaving the page", () => {
  it.each(["latest phrase", "first phrase"])(
    "sends the newest words, and only if they differ: %s",
    async (latest) => {
      const first = Promise.withResolvers<unknown>();
      const page = await openEditor((index) =>
        index === 1 ? first.promise : { triggers: [latest] },
      );
      for (const text of ["first phrase", "intermediate phrase"]) {
        page.type(text);
        await pass(400);
      }
      expect(page.sent()).toHaveLength(1);
      page.type(latest);
      page.destroy();
      first.resolve({ triggers: ["first phrase"] });
      await vi.advanceTimersByTimeAsync(400);
      expect(page.sent()).toEqual(
        latest === "first phrase" ? [["first phrase"]] : [["first phrase"], ["latest phrase"]],
      );
      expect(toasts()).toEqual([]);
    },
  );

  it("shows a save that is still running when the page comes back, and no message of it before", async () => {
    const running = Promise.withResolvers<unknown>();
    const page = await openEditor(() => running.promise);
    page.type("new phrase");
    await pass(400);
    page.destroy();
    const reopened = show(page.gateway);
    await pass();
    expect([reopened.field()?.value, reopened.status()]).toEqual(["new phrase", "saving"]);
    reopened.destroy();
    running.reject(new Error("no"));
    await vi.advanceTimersByTimeAsync(0);
    expect(toasts()).toEqual([]);
    const later = show(page.gateway);
    expect(later.alert()?.textContent).toContain(SAVE_FAILED);
  });
});

describe("a lost connection", () => {
  it.each(["debounce", "in-flight"])("keeps the words, cut off in %s", async (timing) => {
    const interrupted = Promise.withResolvers<unknown>();
    const inFlight = timing === "in-flight";
    const page = await openEditor((index) =>
      inFlight && index === 1 ? interrupted.promise : { triggers: ["hello computer"] },
    );
    page.type("hello computer");
    await pass(inFlight ? 400 : 100);
    page.gateway.setConnected(false);
    await pass();
    expect(page.field()?.value).toBe("hello computer");
    expect(page.alert()?.textContent).toContain(inFlight ? SAVE_FAILED : DISCONNECTED);
    expect(page.retry()?.disabled).toBe(true);
    const before = inFlight ? 1 : 0;
    await pass(400);
    expect(page.sent()).toHaveLength(before);
    page.gateway.setConnected(true);
    await pass(400);
    expect(page.retry()?.disabled).toBe(false);
    expect(page.sent()).toHaveLength(before);

    page.type("hello computer again");
    await pass(400);
    expect(page.sent().slice(before)).toEqual([["hello computer again"]]);
    expect([page.alert(), page.field()?.value]).toEqual([null, "hello computer"]);
    if (inFlight) {
      interrupted.reject(new Error("Retired connection closed"));
      await pass();
    }
    expect([page.alert(), toasts()]).toEqual([null, []]);
  });

  it.each([false, true])(
    "gives a draft back only to its own gateway (another one: %s)",
    async (another) => {
      let words = ["openclaw"];
      const page = await openEditor(
        () => ({ triggers: ["retained phrase"] }),
        () => words,
      );
      page.type("initial phrase");
      page.gateway.setConnected(false);
      page.type("retained phrase");
      await pass(400);
      page.destroy();
      words = ["other gateway phrase"];
      page.gateway.setConnected(true, another ? "wss://other-gateway.example.test" : undefined);
      const reopened = show(page.gateway);
      await pass();
      if (another) {
        expect([reopened.field()?.value, reopened.alert()]).toEqual(["other gateway phrase", null]);
        return;
      }
      expect(reopened.field()?.value).toBe("retained phrase");
      expect(reopened.alert()?.textContent).toContain(DISCONNECTED);
      reopened.retry()!.click();
      await pass();
      expect(page.sent()).toEqual([["retained phrase"]]);
      expect(reopened.alert()).toBeNull();
    },
  );
});
