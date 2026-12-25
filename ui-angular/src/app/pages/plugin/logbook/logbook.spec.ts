import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { LogbookTimelinePayload } from "@ui/pages/plugin/logbook-types.ts";
import {
  logbookClient,
  logbookStatus,
  logbookTimeline,
} from "@ui/pages/plugin/logbook.test-support.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { localDayKey } from "./state/logbook-days";
import { advance, flush, mountLogbook, waitFor } from "./testing/logbook-page";

/** From logbook-view.test.tsx, .readiness.test.tsx and logbook-keyframe.test.tsx in ui/src. */
const TODAY = localDayKey();

beforeEach(() => i18n.setLocale("en"));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function timedTimeline(day: string, card: { title: string } | { detail: string }) {
  const startMs = Date.UTC(2026, 0, 2, 0, 30);
  const endMs = Date.UTC(2026, 0, 2, 1, 30);
  return logbookTimeline(day, [{ ...card, startMs, endMs }]);
}

it("shows a pinned day before capture status while retaining the capture timezone", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-02T12:00:00Z"));
  const status = logbookStatus("2026-01-02", { timeZone: "America/Los_Angeles" });
  const pending = createDeferred<typeof status>();
  let statusReads = 0;
  const request = vi.fn(async (method: string, params: unknown) => {
    if (method === "logbook.status") {
      return statusReads++ === 0 ? status : pending.promise;
    }
    if (method === "logbook.timeline") {
      const day = (params as { day: string }).day;
      return timedTimeline(day, {
        title: day === "2026-01-01" ? "Historical card" : "Current card",
      });
    }
    throw new Error("Unexpected method: " + method);
  });
  const view = mountLogbook(logbookClient(request));
  await waitFor(() => expect(view.container.textContent).toContain("Current card"));
  view.button("Previous day").click();
  try {
    await waitFor(() => expect(view.container.textContent).toContain("Historical card"));
    expect(view.text(".logbook-card__time")).toContain("04:30 PM");
  } finally {
    pending.resolve({ ...status, nodeName: "Settled capture host" });
  }
  await waitFor(() => expect(view.container.textContent).toContain("Settled capture host"));
  for (const method of ["logbook.status", "logbook.timeline"]) {
    expect(request.mock.calls.filter(([called]) => called === method)).toHaveLength(2);
  }
});

it("renders timeline clocks in the capture host timezone and preserves detail text", async () => {
  const day = "2026-01-01";
  const status = logbookStatus(day, { timeZone: "America/Los_Angeles" });
  const timeline = timedTimeline(day, { detail: "  API_TOKEN = computeToken()  " });
  const view = mountLogbook(
    logbookClient(async (method) =>
      structuredClone(method === "logbook.status" ? status : timeline),
    ),
  );
  await waitFor(() => expect(view.query(".logbook-card__header")).not.toBeNull());
  const header = view.query<HTMLButtonElement>(".logbook-card__header")!;
  expect(header.getAttribute("aria-expanded")).toBe("false");
  header.click();
  flush();
  expect(header.getAttribute("aria-expanded")).toBe("true");
  const body = document.getElementById(header.getAttribute("aria-controls") ?? "");
  expect(body).toBe(view.query(".logbook-card__body"));
  expect(view.text(".logbook-card__time")).toBe("04:30 PM–05:30 PM");
  expect(view.text(".logbook-card__duration")).toBe("1h");
  expect(view.query(".logbook-card__detail")?.textContent).toBe("API_TOKEN = computeToken()");
});

it("keeps action focus and capture toggle state current across refreshes", async () => {
  vi.useFakeTimers();
  const day = "2026-01-01";
  let serverStatus = logbookStatus(day, { captureEnabled: false, todayCards: 0 });
  const request = vi.fn(async (method: string, params: unknown) => {
    if (method === "logbook.capture.set") {
      serverStatus = { ...serverStatus, capturePaused: (params as { paused: boolean }).paused };
      return serverStatus;
    }
    if (method === "logbook.status") {
      return serverStatus;
    }
    if (method === "logbook.timeline") {
      return logbookTimeline(day);
    }
    throw new Error(`Unexpected Logbook request: ${method}`);
  });
  const view = mountLogbook(logbookClient(request));
  await waitFor(() => expect(view.queryButton("Pause capture")).not.toBeNull());
  const toggle = view.button("Pause capture");
  expect(toggle.disabled).toBe(true);
  expect(view.text(".logbook__chip")).toBe("Capture off");
  const analyze = view.button("Analyze now");
  analyze.focus();

  serverStatus = { ...serverStatus, captureEnabled: true };
  await advance(30_000);
  expect(view.button("Pause capture")).toBe(toggle);
  expect(toggle.disabled).toBe(false);
  expect(document.activeElement).toBe(analyze);

  for (const paused of [true, false]) {
    toggle.click();
    await advance();
    expect(view.button(paused ? "Resume capture" : "Pause capture")).toBe(toggle);
    expect(toggle.getAttribute("aria-busy")).toBeNull();
  }

  serverStatus = { ...serverStatus, captureEnabled: false };
  await advance(30_000);
  expect(toggle.disabled).toBe(true);
});

it("admits Today once and keeps its pending cue through the current-day timeline read", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 6, 4, 12));
  const today = "2026-07-04";
  const past = "2026-07-03";
  const pastTimeline = logbookTimeline(past, [{ title: "Past card" }]);
  const todayTimeline = logbookTimeline(today, [{ title: "Today card" }]);
  const pendingPast = createDeferred<typeof pastTimeline>();
  const pendingToday = createDeferred<typeof todayTimeline>();
  let returning = false;
  const request = vi.fn(async (method: string, params: unknown) => {
    if (method === "logbook.status") {
      return logbookStatus(today);
    }
    const { day } = params as { day: string };
    if (day === past) {
      return returning ? pendingPast.promise : pastTimeline;
    }
    return returning ? pendingToday.promise : todayTimeline;
  });
  const view = mountLogbook(logbookClient(request));
  await waitFor(() => expect(view.container.textContent).toContain("Today card"));
  expect(view.queryButton("Today")).toBeNull();
  expect(view.button("Next day").getAttribute("aria-disabled")).toBe("true");
  request.mockClear();
  view.button("Next day").click();
  expect(request).not.toHaveBeenCalled();
  view.button("Previous day").click();
  await waitFor(() => expect(view.container.textContent).toContain("Past card"));
  expect(view.button("Next day").getAttribute("aria-disabled")).toBeNull();

  request.mockClear();
  returning = true;
  const button = view.button("Today");
  button.focus();
  button.click();
  button.click();
  expect(request.mock.calls).toEqual([
    ["logbook.status", {}],
    ["logbook.timeline", { day: past }],
  ]);
  await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
  expect(button.getAttribute("aria-disabled")).toBe("true");

  pendingPast.resolve(pastTimeline);
  await waitFor(() => expect(request).toHaveBeenLastCalledWith("logbook.timeline", { day: today }));
  expect(view.button("Today")).toBe(button);
  expect(button.getAttribute("aria-busy")).toBe("true");
  pendingToday.resolve(todayTimeline);
  await waitFor(() => expect(view.container.textContent).toContain("Today card"));
  expect(view.queryButton("Today")).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(view.button("Previous day")));
});

it("rolls over to the new day of the gateway without an empty moment", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 6, 4, 23, 59, 50));
  let today = "2026-07-04";
  const next = createDeferred<LogbookTimelinePayload>();
  const view = mountLogbook(
    logbookClient(async (method, params) => {
      if (method === "logbook.status") {
        return logbookStatus(today);
      }
      const { day } = params as { day: string };
      return day === "2026-07-05" ? next.promise : logbookTimeline(day, [{ title: "Late card" }]);
    }),
  );
  await advance();
  expect(view.text(".logbook-card__title")).toBe("Late card");
  today = "2026-07-05";
  await advance(30_000);
  expect(view.text(".logbook__day")).toBe("2026-07-04");
  expect(view.text(".logbook-card__title")).toBe("Late card");
  next.resolve(logbookTimeline("2026-07-05", [{ title: "Early card" }]));
  await advance();
  expect(view.text(".logbook__day")).toBe("2026-07-05");
  expect(view.text(".logbook-card__title")).toBe("Early card");
});

it("asks for nothing, and offers nothing, while there is no connection", async () => {
  const view = mountLogbook(null);
  await waitFor(() => expect(view.text(".logbook__day")).toBe(localDayKey()));
  for (const name of ["Previous day", "Next day", "Analyze now", "Refresh", "Generate", "Ask"]) {
    expect(view.button(name).disabled, name).toBe(true);
  }
  expect(view.query(".logbook__empty")).toBeNull();
});

type Frame = { base64: string; format: string };

function reopen(card: HTMLButtonElement) {
  card.click();
  flush();
  card.click();
  flush();
}

async function mountFrame(frame: Promise<Frame>, count = 1) {
  const request = vi.fn((method: string) => {
    switch (method) {
      case "logbook.status":
        return logbookStatus(TODAY);
      case "logbook.timeline":
        return logbookTimeline(
          TODAY,
          Array.from({ length: count }, (_, index) => ({
            id: index + 1,
            title: "Synthetic work",
            detail: "Retained detail",
            keyframeId: index + 3,
          })),
        );
      case "logbook.frame":
        return frame;
      default:
        throw new Error(`Unexpected Logbook request: ${method}`);
    }
  });
  const view = mountLogbook(createTestGatewayClient(request));
  const frameRequests = () => request.mock.calls.filter(([method]) => method === "logbook.frame");
  await waitFor(() => expect(view.query(".logbook-card__header")).not.toBeNull());
  const card = view.query<HTMLButtonElement>(".logbook-card__header")!;
  card.click();
  await waitFor(() => expect(view.query(".logbook-card__keyframe--loading")).not.toBeNull());
  return { ...view, frameRequests, card };
}

it("keeps an expanded card usable when reopening a held keyframe read", async () => {
  const frame = createDeferred<Frame>();
  const view = await mountFrame(frame.promise);
  reopen(view.card);
  expect(view.query(".logbook-card__keyframe--loading")).not.toBeNull();
  expect(view.query(".logbook-card__detail")?.textContent).toBe("Retained detail");
  frame.resolve({ base64: "AA==", format: "png" });
  await waitFor(() =>
    expect(view.query("img.logbook-card__keyframe")?.getAttribute("src")).toBe(
      "data:image/png;base64,AA==",
    ),
  );
  expect(view.query(".logbook-card__header")).toBe(view.card);
  expect(view.frameRequests()).toHaveLength(1);
});

it("retires a missing keyframe without retrying when its card reopens", async () => {
  const frame = createDeferred<Frame>();
  const view = await mountFrame(frame.promise);
  frame.reject(new Error("Keyframe was pruned"));
  await waitFor(() => expect(view.query(".logbook-card__keyframe")).toBeNull());
  reopen(view.card);
  expect(view.query(".logbook-card__keyframe")).toBeNull();
  expect(view.query(".logbook-card__detail")?.textContent).toBe("Retained detail");
  expect(view.frameRequests()).toHaveLength(1);
});

it("retains expanded images when the bounded cache evicts their source", async () => {
  const frame = createDeferred<Frame>();
  const view = await mountFrame(frame.promise, 49);
  const images = () => view.all("img.logbook-card__keyframe");
  for (const header of view.all<HTMLButtonElement>(".logbook-card__header").slice(1)) {
    header.click();
  }
  await waitFor(() => expect(view.frameRequests()).toHaveLength(49));
  frame.resolve({ base64: "AA==", format: "png" });
  await waitFor(() => expect(images()).toHaveLength(49));
  expect(view.frameRequests()).toHaveLength(49);
  reopen(view.card);
  await waitFor(() => expect(images()).toHaveLength(49));
  expect(view.frameRequests()).toHaveLength(50);
});

it("shows both shared keyframes as pending until their one request resolves", async () => {
  const frame = createDeferred<Frame>();
  const timeline = logbookTimeline(TODAY, [
    { id: 1, title: "First card", keyframeId: 42 },
    { id: 2, title: "Shared frame", keyframeId: 42 },
  ]);
  const frameRequest = vi.fn(() => frame.promise);
  const view = mountLogbook(
    createTestGatewayClient((method) =>
      method === "logbook.status"
        ? logbookStatus(TODAY)
        : method === "logbook.frame"
          ? frameRequest()
          : timeline,
    ),
  );
  await waitFor(() => expect(view.all(".logbook-card__header")).toHaveLength(2));
  view.all(".logbook-card__header").forEach((header) => header.click());
  await waitFor(() => expect(view.all(".logbook-card__keyframe--loading")).toHaveLength(2));
  expect(frameRequest).toHaveBeenCalledTimes(1);
  frame.resolve({ format: "png", base64: "synthetic-preview" });
  await waitFor(() => expect(view.all("img.logbook-card__keyframe")).toHaveLength(2));
  expect(view.all("img.logbook-card__keyframe").map((image) => image.getAttribute("src"))).toEqual(
    Array(2).fill("data:image/png;base64,synthetic-preview"),
  );
  expect(view.all(".logbook-card__keyframe--loading")).toHaveLength(0);
});

it("keeps the side editor usable while a delayed timeline fails and retries", async () => {
  const pending = createDeferred<LogbookTimelinePayload>();
  let retry = false;
  const view = mountLogbook(
    createTestGatewayClient((method) =>
      method === "logbook.status"
        ? logbookStatus(TODAY)
        : retry
          ? logbookTimeline(TODAY)
          : pending.promise,
    ),
  );
  await waitFor(() => expect(view.text(".logbook__timeline")).toContain("Loading"));
  const input = view.field();
  view.type("Keep this question");
  pending.reject(new Error("Timeline unavailable"));
  await waitFor(() =>
    expect(view.getByRole("alert").textContent).toContain("Timeline unavailable"),
  );
  expect(view.query(".logbook__empty")).toBeNull();
  retry = true;
  view.button("Refresh").click();
  await waitFor(() => expect(view.query(".logbook__empty")).not.toBeNull());
  expect(view.queryByRole("alert")).toBeNull();
  expect(view.field()).toBe(input);
  expect(input.value).toBe("Keep this question");
});

it("keeps an expanded card mounted while a foreground refresh is pending", async () => {
  const refresh = createDeferred<LogbookTimelinePayload>();
  const timeline = logbookTimeline(TODAY, [{ title: "Synthetic work", detail: "Retained detail" }]);
  let loaded = false;
  const view = mountLogbook(
    createTestGatewayClient((method) => {
      if (method === "logbook.status") {
        return logbookStatus(TODAY);
      }
      if (loaded) {
        return refresh.promise;
      }
      loaded = true;
      return timeline;
    }),
  );
  await waitFor(() => expect(view.query(".logbook-card__header")).not.toBeNull());
  const card = view.query<HTMLButtonElement>(".logbook-card__header")!;
  const detail = () => view.text(".logbook-card__detail");
  card.click();
  flush();
  view.button("Refresh").click();
  flush();
  expect(view.query(".logbook-card__header")).toBe(card);
  expect(detail()).toContain("Retained detail");
  refresh.resolve({ ...timeline, cards: [{ ...timeline.cards[0]!, title: "Updated work" }] });
  await waitFor(() => expect(card.textContent).toContain("Updated work"));
  expect(view.query(".logbook-card__header")).toBe(card);
  expect(detail()).toContain("Retained detail");
});
