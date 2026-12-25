import { i18n } from "@ui/i18n/index.ts";
import type {
  LogbookStatusPayload,
  LogbookTimelinePayload,
} from "@ui/pages/plugin/logbook-types.ts";
import {
  logbookClient,
  logbookStatus,
  logbookTimeline,
} from "@ui/pages/plugin/logbook.test-support.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { mountLogbook, waitFor } from "../testing/logbook-page";

const DAY = "2026-07-04";
const NODE_ID = "9f86d081884c7d659a2feaa0c55ad015";

beforeEach(() => i18n.setLocale("en"));

async function mount(
  options: {
    status?: Partial<LogbookStatusPayload>;
    stats?: Partial<LogbookTimelinePayload["stats"]>;
    ask?: (params: unknown) => Promise<unknown>;
  } = {},
) {
  const timeline = logbookTimeline(DAY);
  const ask = vi.fn(options.ask ?? (async () => ({ answer: "You wrote the release notes." })));
  const view = mountLogbook(
    logbookClient(async (method, params) => {
      if (method === "logbook.ask") {
        return ask(params);
      }
      return method === "logbook.status"
        ? logbookStatus(DAY, { visionModelSource: "config", ...options.status })
        : { ...timeline, stats: { ...timeline.stats, ...options.stats } };
    }),
  );
  await waitFor(() => expect(view.query(".logbook__empty")).not.toBeNull());
  return { ...view, ask };
}

it("says what the capture waits for, and gives the reasons to the keyboard too", async () => {
  const view = await mount({
    status: {
      nodeName: "Studio Mac",
      pendingFrames: 12,
      analysisRunning: true,
      lastCaptureError: "node offline",
      lastBatch: { id: 3, day: DAY, status: "error", endMs: 1, error: "model timed out" },
      visionModelSource: "missing",
    },
  });
  const chips = view.all(".logbook__chip");
  expect(chips.map((chip) => chip.textContent.replace(/\s+/gu, " ").trim())).toEqual([
    "Capturing every 30s",
    "Studio Mac",
    "12 frames queued",
    "Analyzing…",
    "Capture error",
    "Analysis error",
    "No vision model",
  ]);
  expect(chips[0]?.classList).toContain("logbook__chip--warn");
  expect(chips.slice(4).map((chip) => chip.title)).toEqual([
    "node offline",
    "model timed out",
    "Set plugins.entries.logbook.config.visionModel or configure tools.media models.",
  ]);
  expect(chips.slice(4).map((chip) => chip.tabIndex)).toEqual([0, 0, 0]);
});

it("shortens the id of a device without a name, and opens it on request", async () => {
  const view = await mount({ status: { nodeId: NODE_ID } });
  const device = view.query<HTMLDetailsElement>(".logbook__device-details")!;
  expect(device.open).toBe(false);
  expect(view.text(".logbook__device-details summary")).toBe("9f86d081…c55ad015");
  expect(view.text(".logbook__device-details code")).toBe(NODE_ID);
});

it("shows where the time of the day went", async () => {
  const minute = 60_000;
  const view = await mount({
    stats: {
      trackedMs: 100 * minute,
      distractionMs: 25 * minute,
      categories: ["Coding", "Review", "Mail", "Chat", "Docs", "Music", "Other"].map(
        (category, index) => ({ category, ms: index === 6 ? 0 : (60 * minute) / 4 ** index }),
      ),
      apps: ["one.example", "two.example", "3", "4", "5", "6"].map((domain) => ({
        domain,
        ms: minute,
      })),
    },
  });
  expect(view.text(".logbook-stats__focus-legend")).toContain("75% focus");
  expect(view.text(".logbook-stats__focus-legend")).toContain("1h 40m tracked");
  const widths = view.all(".logbook-stats__category-fill").map((fill) => fill.style.width);
  expect(widths).toEqual(["100%", "25%", "6%", "6%", "6%", "6%"]);
  expect(view.all(".logbook-stats__app").map((app) => app.textContent.trim())).toEqual([
    "one.example",
    "two.example",
    "3",
    "4",
    "5",
  ]);
});

it("hides the summary of a day without time in it", async () => {
  const view = await mount();
  expect(view.container.textContent).not.toContain("Day at a glance");
});

const enter = (options: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", {
    key: "Enter",
    bubbles: true,
    composed: true,
    cancelable: true,
    ...options,
  });

it("sends a question with Enter, once, and keeps it beside the answer", async () => {
  const answer = Promise.withResolvers<unknown>();
  const view = await mount({ ask: () => answer.promise });
  const ask = view.button("Ask");
  expect(ask.disabled).toBe(true);
  view.type("   ");
  expect(ask.disabled).toBe(true);
  view.type("  What did I write? ");
  expect(ask.disabled).toBe(false);
  view.field().dispatchEvent(enter());
  await waitFor(() => expect(ask.getAttribute("aria-busy")).toBe("true"));
  view.field().dispatchEvent(enter());
  expect(view.ask).toHaveBeenCalledExactlyOnceWith({ day: DAY, question: "What did I write?" });
  answer.resolve({ answer: "The release notes." });
  await waitFor(() => expect(view.text(".logbook-ask__answer")).toBe("The release notes."));
  expect(view.field().value).toBe("  What did I write? ");
});

it("leaves Enter to an input method that is composing", async () => {
  const view = await mount();
  view.type("にほん");
  view.field().dispatchEvent(enter({ isComposing: true }));
  view
    .field()
    .dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, composed: true }));
  view.field().dispatchEvent(enter());
  expect(view.ask).not.toHaveBeenCalled();
  view
    .field()
    .dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true, composed: true }));
  view.field().dispatchEvent(enter());
  await waitFor(() => expect(view.ask).toHaveBeenCalledOnce());
});
