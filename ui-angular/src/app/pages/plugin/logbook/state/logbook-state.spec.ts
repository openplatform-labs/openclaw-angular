import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import {
  logbookClient,
  logbookStatus,
  logbookTimeline,
} from "@ui/pages/plugin/logbook.test-support.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockDocumentVisibility } from "../../../../core/adapters/testing/gateway-fixture";
import { advance, createModel as createModelFor } from "../testing/logbook-page";
import { localDayKey, shiftDay } from "./logbook-days";

/** From logbook-view.test.tsx and logbook-keyframe.test.tsx in ui/src/pages/plugin. */
type Request = Parameters<typeof logbookClient>[0];
const createModel = (request: Request) => createModelFor(logbookClient(request));

function dayResponse(method: string, day: string, title: string) {
  return method === "logbook.status" ? logbookStatus(day) : logbookTimeline(day, [{ title }], 1);
}

function pendingRefresh(title?: string) {
  const pending = createDeferred<string>();
  const first = new Set(["logbook.status", "logbook.timeline"]);
  const request = vi.fn(async (method: string) => {
    if (method === "logbook.analyze.now") {
      return { started: true };
    }
    const current = first.delete(method) ? await pending.promise : title;
    if (current === undefined) {
      throw new Error(`Unexpected refresh request: ${method}`);
    }
    return dayResponse(method, "2026-07-04", current);
  });
  return { request, resolve: pending.resolve };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 6, 4, 12).getTime() });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("names the days of the local calendar, also across a change of the clocks", () => {
  expect(localDayKey(new Date(2026, 0, 2, 23, 59))).toBe("2026-01-02");
  expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  for (const day of ["2026-03-29", "2026-10-25", "2026-03-08", "2026-11-01"]) {
    expect(shiftDay(shiftDay(day, 1), -1)).toBe(day);
  }
});

describe("Logbook request ownership", () => {
  it("allows a new day and a new Today request to supersede a held Today request", async () => {
    const today = "2026-07-04";
    const firstDay = "2026-07-03";
    const secondDay = "2026-07-02";
    const pendingFirst = createDeferred<ReturnType<typeof logbookTimeline>>();
    const pendingSecond = createDeferred<ReturnType<typeof logbookTimeline>>();
    let heldDay: string | undefined;
    const request = vi.fn(async (method: string, params: unknown) => {
      if (method === "logbook.status") {
        return logbookStatus(today);
      }
      const { day } = params as { day: string };
      if (day === heldDay) {
        return (day === firstDay ? pendingFirst : pendingSecond).promise;
      }
      return logbookTimeline(day);
    });
    const model = createModel(request);
    await model.load({ day: firstDay });
    heldDay = firstDay;
    const first = model.load({ today: true });
    request.mockClear();
    await advance(30_000);
    expect(request).not.toHaveBeenCalled();

    await model.load({ day: secondDay });
    heldDay = secondDay;
    const second = model.load({ today: true });
    pendingFirst.resolve(logbookTimeline(firstDay));
    await first;
    expect(model.state.todayPending).toBe(true);
    expect(model.state.day).toBe(secondDay);
    expect(model.state.timeline?.day).toBe(secondDay);

    pendingSecond.resolve(logbookTimeline(secondDay));
    await second;
    expect(model.state.timeline?.day).toBe(today);
    expect(model.state.todayPending).toBe(false);
  });

  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])(
    "retires Ask on date change (return to original=%s, old reply refused=%s)",
    async (back, refuse) => {
      const today = "2026-07-04";
      const previous = "2026-07-03";
      const old = createDeferred<{ answer: string }>();
      const fresh = createDeferred<{ answer: string }>();
      const request = vi.fn((method: string, params: unknown) => {
        if (method !== "logbook.ask") {
          return Promise.resolve(dayResponse(method, today, "Selected timeline"));
        }
        return (params as { question: string }).question === "Original question"
          ? old.promise
          : fresh.promise;
      });
      const model = createModel(request);
      await model.load();
      const retired = model.ask("Original question");
      await model.load({ day: previous });
      if (back) {
        await model.load({ day: today });
      }
      const current = model.ask("Current question");
      expect(current).toBeDefined();
      expect(model.ask("Duplicate question")).toBeUndefined();
      expect(request.mock.calls.filter(([method]) => method === "logbook.ask")).toEqual([
        ["logbook.ask", { day: today, question: "Original question" }],
        ["logbook.ask", { day: back ? today : previous, question: "Current question" }],
      ]);
      if (refuse) {
        old.reject(new Error("Retired refusal"));
      } else {
        old.resolve({ answer: "Retired answer" });
      }
      await retired;
      expect(model.state.askLoading).toBe(true);
      expect(model.state.error).toBeNull();
      expect(model.state.askAnswer).toBeNull();
      fresh.resolve({ answer: "Current answer" });
      await current;
      expect(model.state.askLoading).toBe(false);
      expect(model.state.askAnswer).toBe("Current answer");
    },
  );

  it("does not poll for an owner that is already gone", () => {
    const request = vi.fn(async () => null);
    createModel(request).dispose();
    vi.advanceTimersByTime(60_000);
    expect(request).not.toHaveBeenCalled();
  });

  it("pauses background reads while hidden and catches up once on return", async () => {
    const show = mockDocumentVisibility("hidden");
    const request = vi.fn(async (method: string) =>
      method === "logbook.analyze.now"
        ? { started: true }
        : dayResponse(method, "2026-07-04", "Current timeline"),
    );
    const model = createModel(request);
    await advance(90_000);
    expect(request).not.toHaveBeenCalled();

    show("visible");
    await advance();
    expect(request).toHaveBeenCalledTimes(2);
    show("visible");
    await advance();
    expect(request).toHaveBeenCalledTimes(2);
    await advance(30_000);
    expect(request).toHaveBeenCalledTimes(4);

    show("hidden");
    await advance(90_000);
    expect(request).toHaveBeenCalledTimes(4);
    await model.analyze();
    await advance();
    expect(request).toHaveBeenCalledTimes(7);
    expect(model.state.timeline?.cards[0]?.title).toBe("Current timeline");

    model.dispose();
    show("visible");
    await advance(30_000);
    expect(request).toHaveBeenCalledTimes(7);
  });

  it.each(["analysis", "queued analysis", "disposed"] as const)(
    "serializes %s refreshes and admits only live results",
    async (mode) => {
      const { request, resolve } = pendingRefresh(mode === "disposed" ? undefined : "Resumed poll");
      const model = createModel(request);
      const state = model.state;
      if (mode !== "analysis") {
        await vi.advanceTimersByTimeAsync(30_000);
        expect(request).toHaveBeenCalledTimes(2);
      }
      const analysis = model.analyze();
      expect(state.analysisPending).toBe(true);
      await model.analyze();
      await analysis;
      expect(state.analysisPending).toBe(false);
      expect(request).toHaveBeenCalledTimes(3);
      if (mode === "disposed") {
        model.dispose();
      }
      await vi.advanceTimersByTimeAsync(mode === "analysis" ? 60_000 : 0);
      expect(request).toHaveBeenCalledTimes(3);
      resolve("First refresh");
      await vi.advanceTimersByTimeAsync(0);
      if (mode === "disposed") {
        expect(request).toHaveBeenCalledTimes(3);
        expect(state.timeline).toBeNull();
        return;
      }
      if (mode !== "queued analysis") {
        expect(state.timeline?.cards[0]?.title).toBe("First refresh");
        await vi.advanceTimersByTimeAsync(30_000);
      }
      expect(request).toHaveBeenCalledTimes(5);
      expect(state.timeline?.cards[0]?.title).toBe("Resumed poll");
    },
  );

  it("keeps a failed status load admitted until its timeline settles", async () => {
    const pending = createDeferred<ReturnType<typeof logbookTimeline>>();
    let historical = false;
    const request = vi.fn(async (method: string) => {
      if (!historical) {
        return dayResponse(method, "2026-07-04", "Current card");
      }
      if (method === "logbook.status") {
        throw new Error("Capture status unavailable");
      }
      return pending.promise;
    });
    const model = createModel(request);
    await model.load();
    historical = true;
    let settled = false;
    const load = model.load({ day: "2026-07-03" }).then(() => {
      settled = true;
    });
    await advance();
    try {
      expect(settled).toBe(false);
      expect(model.state.loading).toBe(true);
    } finally {
      pending.resolve(logbookTimeline("2026-07-03", [{ title: "Historical card" }]));
      await load;
    }
    expect(model.state.timeline?.cards[0]?.title).toBe("Historical card");
    expect(model.state.error).toBe("Capture status unavailable");
    expect(model.state.loading).toBe(false);
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("keeps a capture acknowledgement newer than a delayed analysis refresh", async () => {
    const day = "2026-07-04";
    const status = logbookStatus(day);
    const timeline = createDeferred<ReturnType<typeof logbookTimeline>>();
    const model = createModel((method) => {
      if (method === "logbook.timeline") {
        return timeline.promise;
      }
      return Promise.resolve(
        method === "logbook.status"
          ? status
          : method === "logbook.capture.set"
            ? { ...status, capturePaused: true }
            : { started: true },
      );
    });
    await model.analyze();
    await model.setCapturePaused(true);
    expect(model.state.status?.capturePaused).toBe(true);
    timeline.resolve(logbookTimeline(day, [{ title: "Refreshed activity" }]));
    await advance();
    expect(model.state.timeline?.cards[0]?.title).toBe("Refreshed activity");
    expect(model.state.status?.capturePaused).toBe(true);
  });

  it("discards a capture result after its polling owner retires", async () => {
    const pending = createDeferred<unknown>();
    const model = createModel(() => pending.promise);
    const request = model.setCapturePaused(true);
    model.dispose();
    pending.resolve(logbookStatus("2026-07-04"));
    await request;
    expect(model.state.status).toBeNull();
  });

  it.each(["standup", "ask"] as const)(
    "retires older reads and %s results when the day changes",
    async (action) => {
      const older = pendingRefresh();
      const pending = createDeferred<unknown>();
      let newer = false;
      const request = vi.fn((method: string) =>
        method === "logbook.standup" || method === "logbook.ask"
          ? pending.promise
          : newer
            ? Promise.resolve(dayResponse(method, "2026-07-05", "New day"))
            : older.request(method),
      );
      const model = createModel(request);
      const state = model.state;
      const read = model.load({ day: "2026-07-04" });
      const result = action === "standup" ? model.standup(false) : model.ask("What did I do?");
      expect(request).toHaveBeenCalledWith("logbook.timeline", { day: "2026-07-04" });
      newer = true;
      await model.load({ day: "2026-07-05" });
      expect(request).toHaveBeenCalledWith("logbook.timeline", { day: "2026-07-05" });
      older.resolve("Old day");
      pending.resolve(
        action === "standup"
          ? { day: "2026-07-04", text: "Old day", updatedMs: 1 }
          : { answer: "Old day" },
      );
      await Promise.all([read, result]);
      expect(state.status?.today).toBe("2026-07-05");
      expect(state.timeline?.cards[0]?.title).toBe("New day");
      expect(state.loading).toBe(false);
      expect(action === "standup" ? state.standup : state.askAnswer).toBeNull();
    },
  );
});

it.each(["resolve", "reject"] as const)(
  "discards a retired connection's frame %s without affecting the replacement",
  async (outcome) => {
    type Frame = { base64: string; format: string };
    const oldFrame = createDeferred<Frame>();
    const old = createModelFor(createTestGatewayClient(() => oldFrame.promise));
    const oldState = old.state;
    const oldRead = old.loadFrame(3);
    old.dispose();
    const frame = createDeferred<Frame>();
    const current = createModelFor(createTestGatewayClient(() => frame.promise));
    const read = current.loadFrame(3);
    if (outcome === "resolve") {
      oldFrame.resolve({ base64: "OLD=", format: "png" });
    } else {
      oldFrame.reject(new Error("Old frame was pruned"));
    }
    expect(await oldRead).toBeUndefined();
    expect(oldState.framePreviews.size).toBe(0);
    expect(oldState.framePreviewFailed.size).toBe(0);
    expect(current.state.framePreviews.size).toBe(0);
    expect(current.state.framePreviewFailed.size).toBe(0);
    frame.resolve({ base64: "NEW=", format: "png" });
    expect(await read).toBe("data:image/png;base64,NEW=");
  },
);
