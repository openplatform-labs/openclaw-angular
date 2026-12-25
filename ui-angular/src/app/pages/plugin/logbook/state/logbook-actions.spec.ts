import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { LogbookStatusPayload } from "@ui/pages/plugin/logbook-types.ts";
import {
  logbookClient,
  logbookStatus,
  logbookTimeline,
} from "@ui/pages/plugin/logbook.test-support.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { mountLogbook, waitFor, watchToasts } from "../testing/logbook-page";

/** From ui/src/pages/plugin/logbook-actions.test.tsx. */
const initialStatus = logbookStatus("2026-01-01", { todayCards: 0 });

function clientFor(
  action: (method: string) => Promise<unknown>,
  status = initialStatus,
): GatewayBrowserClient {
  return logbookClient(async (method, params) =>
    method === "logbook.status"
      ? status
      : method === "logbook.timeline"
        ? logbookTimeline((params as { day: string }).day)
        : action(method),
  );
}

async function mountReady(client: GatewayBrowserClient, retired?: Promise<void>) {
  const toasts = watchToasts();
  const view = mountLogbook(client, retired);
  await waitFor(() => expect(view.queryButton("Pause capture")).not.toBeNull());
  return { ...view, toasts };
}

it.each([
  { paused: false, reject: false },
  { paused: false, reject: true },
  { paused: true, reject: false },
  { paused: true, reject: true },
])(
  "reports pending capture before acknowledgement (paused=$paused, reject=$reject)",
  async ({ paused, reject }) => {
    const status = { ...initialStatus, capturePaused: paused };
    const pending = Promise.withResolvers<LogbookStatusPayload>();
    onTestFinished(() => pending.resolve(status));
    const toasts = watchToasts();
    const view = mountLogbook(clientFor(() => pending.promise, status));
    const before = paused ? "Resume capture" : "Pause capture";
    const after = paused ? "Pause capture" : "Resume capture";
    await waitFor(() => expect(view.queryButton(before)).not.toBeNull());
    const button = view.button(before);
    button.focus();
    button.click();
    await waitFor(() => expect(button.textContent.trim()).toBe(after));
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    const chip = () => view.text(".logbook__chip");
    expect.soft(chip()).toBe(paused ? "Resuming capture…" : "Pausing capture…");
    if (reject) {
      pending.reject(new Error("Capture change rejected."));
    } else {
      pending.resolve({ ...status, capturePaused: !paused });
    }
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBeNull());
    expect(view.button(reject ? before : after)).toBe(button);
    expect(chip()).toBe((reject ? paused : !paused) ? "Capture paused" : "Capturing every 30s");
    if (reject) {
      expect(view.queryByRole("alert")).toBeNull();
      expect(toasts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          severity: "error",
          signal: expect.any(AbortSignal),
          message: "Couldn’t confirm the capture change.",
          description: "Capture change rejected.",
        }),
      );
    }
  },
);

it.each([
  { action: "Generate", title: "Standup unavailable" },
  { action: "Analyze now", title: "Couldn’t confirm that analysis started." },
])("reports a rejected $action only through the shared toast", async ({ action, title }) => {
  const view = await mountReady(
    clientFor(async () => {
      throw new Error("Synthetic action unconfirmed.");
    }),
  );
  view.button(action).click();
  await waitFor(() =>
    expect(view.toasts).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        severity: "error",
        signal: expect.any(AbortSignal),
        message: title,
        description: "Synthetic action unconfirmed.",
      }),
    ),
  );
  expect(view.queryByRole("alert")).toBeNull();
});

it("replaces a confirmed Analyze refusal when the next outcome is unconfirmed", async () => {
  const reason = "analysis already running";
  const request = vi
    .fn()
    .mockResolvedValueOnce({ started: false, reason })
    .mockRejectedValueOnce(new Error("Analysis acknowledgement unavailable."));
  const view = await mountReady(clientFor(request));
  const analyze = view.button("Analyze now");
  analyze.click();
  await waitFor(() => {
    expect(view.getByRole("alert").textContent.trim()).toBe(reason);
    expect(analyze.getAttribute("aria-describedby")).toBe("logbook-analysis-error");
    expect(view.getByRole("alert").id).toBe("logbook-analysis-error");
  });
  analyze.click();
  await waitFor(() => expect(view.toasts).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(view.queryByRole("alert")).toBeNull());
  expect(analyze.getAttribute("aria-describedby")).toBeNull();
  expect(request.mock.calls).toEqual([["logbook.analyze.now"], ["logbook.analyze.now"]]);
});

it.each([
  { action: "Pause capture", title: "Couldn’t confirm the capture change." },
  { action: "Analyze now", title: "Couldn’t confirm that analysis started." },
  { action: "Generate" },
  { action: "Regenerate" },
  { action: "Ask" },
])(
  "scopes a late $action rejection to its owner after changing days",
  async ({ action, title }) => {
    const pending = Promise.withResolvers<unknown>();
    onTestFinished(() => pending.resolve({}));
    const request = vi.fn(() => pending.promise);
    if (action === "Regenerate") {
      request.mockResolvedValueOnce({
        day: initialStatus.today,
        text: "Retained standup",
        updatedMs: 1,
      });
    }
    const view = await mountReady(clientFor(request));
    if (action === "Regenerate") {
      view.button("Generate").click();
      await waitFor(() => expect(view.text(".logbook-standup__body")).toBe("Retained standup"));
    } else if (action === "Ask") {
      view.type("What changed today?");
    }
    view.button(action).click();
    view.button("Previous day").click();
    await waitFor(() => expect(view.text(".logbook__day")).toBe("2025-12-31"));
    pending.reject(new Error("Late Logbook refusal."));
    await waitFor(() => {
      const button = view.button(action === "Regenerate" ? "Generate" : action);
      expect(button.disabled).toBe(false);
      expect(button.getAttribute("aria-busy")).not.toBe("true");
    });
    expect(view.queryByRole("alert")).toBeNull();
    if (title) {
      expect(view.toasts).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          severity: "error",
          signal: expect.any(AbortSignal),
          message: title,
          description: "Late Logbook refusal.",
        }),
      );
    } else {
      expect(view.toasts).not.toHaveBeenCalled();
    }
    expect(request).toHaveBeenCalledTimes(action === "Regenerate" ? 2 : 1);
  },
);

it("shows a rejected Regenerate beside the standup that stays", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce({ day: initialStatus.today, text: "Retained standup", updatedMs: 1 })
    .mockRejectedValueOnce(new Error("Standup service unavailable."));
  const view = await mountReady(clientFor(request));
  view.button("Generate").click();
  await waitFor(() => expect(view.queryButton("Regenerate")).not.toBeNull());
  view.button("Regenerate").click();
  await waitFor(() =>
    expect(view.getByRole("alert").textContent.trim()).toBe("Standup service unavailable."),
  );
  expect(view.text(".logbook-standup__body")).toBe("Retained standup");
  expect(view.toasts).not.toHaveBeenCalled();
});

it.each(["Pause capture", "Analyze now", "Generate"])(
  "retires the failed %s toast when its retry is admitted",
  async (action) => {
    const retry = Promise.withResolvers<unknown>();
    onTestFinished(() => retry.resolve({ ...initialStatus, started: true }));
    const request = vi.fn(() => retry.promise).mockRejectedValueOnce(new Error("Not confirmed."));
    const view = await mountReady(clientFor(request));
    view.button(action).click();
    await waitFor(() => expect(view.toasts).toHaveBeenCalledTimes(1));
    const signal = view.toasts.mock.calls[0]?.[0].signal;
    expect(signal?.aborted).toBe(false);
    await waitFor(() => expect(view.button(action).getAttribute("aria-busy")).not.toBe("true"));
    view.button(action).click();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(signal?.aborted).toBe(true);
    expect(view.toasts).toHaveBeenCalledTimes(1);
  },
);

it.each(["capture", "standup", "ask", "analyze"] as const)(
  "retires a held %s action before replacing its view",
  async (kind) => {
    const pending = Promise.withResolvers<unknown>();
    const retired = Promise.withResolvers<void>();
    onTestFinished(() => pending.resolve({}));
    const action = vi.fn(() => pending.promise);
    const view = await mountReady(clientFor(action), retired.promise);
    if (kind === "ask") {
      view.type("What changed today?");
    }
    const name = {
      capture: "Pause capture",
      standup: "Generate",
      ask: "Ask",
      analyze: "Analyze now",
    }[kind];
    const button = view.button(name);
    button.focus();
    button.click();
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    button.click();
    expect(action).toHaveBeenCalledOnce();
    retired.resolve();
    view.destroy();
    pending.reject(new Error("Retired operation failed."));
    await new Promise((resolve) => setTimeout(resolve));
    expect(view.toasts).not.toHaveBeenCalled();
  },
);
