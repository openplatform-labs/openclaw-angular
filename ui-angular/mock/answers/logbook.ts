import type {
  LogbookCardPayload,
  LogbookStatusPayload,
  LogbookTimelinePayload,
} from "../../generated/repo/ui/src/pages/plugin/logbook-types.d.ts";
import {
  type Answers,
  DAY,
  MINUTE,
  type Params,
  Refusal,
  SECOND,
  text,
  wait,
  type World,
} from "./kit.ts";

/** The tab that the Logbook plugin adds to the sidebar. Its page is part of the app. */
export const LOGBOOK_TAB = {
  pluginId: "logbook",
  id: "logbook",
  label: "Logbook",
  icon: "sun",
  group: "control",
};

type Activity = {
  /** Local time, in minutes after midnight. */
  from: number;
  minutes: number;
  title: string;
  summary: string;
  detail?: string;
  category: string;
  app?: string;
  /** What interrupted it: after how many minutes, for how many. */
  distractions?: readonly (readonly [after: number, minutes: number, title: string])[];
  picture?: boolean;
};

const at = (hour: number, minute = 0): number => hour * 60 + minute;

const TODAY: readonly Activity[] = [
  {
    from: at(8, 52),
    minutes: 23,
    title: "Read the messages of the night",
    summary: "Answered two questions about the release and moved the rest to the afternoon.",
    category: "Communication",
    app: "mail.team-one.example",
  },
  {
    from: at(9, 15),
    minutes: 95,
    title: "Wrote the reconnect of the Gateway client",
    summary: "The client now keeps its requests while the connection comes back.",
    detail:
      "Started with the failing test and found that a late answer still changed the page.\n\nMoved the check into the client, so that each page gets it, and ran the tests twice.",
    category: "Coding",
    app: "code.team-one.example",
    distractions: [
      [22, 6, "News"],
      [61, 9, "Chat about lunch"],
    ],
    picture: true,
  },
  {
    from: at(10, 50),
    minutes: 40,
    title:
      "Reviewed the pull request that moves the timeline of the Control UI to the new list, with its keyboard support and its tests",
    summary:
      "Left four comments, two of them about the focus after a day changes, and asked for a picture at 400 pixels.",
    detail: "The long list scrolls well. The focus was lost when the day changed.",
    category: "Review",
    app: "international-catalogue.review-and-publication.gallery.example.org",
    picture: true,
  },
  {
    from: at(11, 30),
    minutes: 30,
    title: "Design meeting about the Logbook",
    summary: "Agreed that the phone shows only the title and the summary.",
    category: "Meeting",
    app: "meet.team-one.example",
  },
  {
    from: at(13, 5),
    minutes: 70,
    title: "Measured the first load",
    summary: "The page of a plugin loads on request now, and the first load is smaller.",
    detail:
      "Archive: measurements-of-the-first-load-before-and-after-the-change-on-a-slow-phone.csv",
    category: "Research",
    app: "docs.team-one.example",
    distractions: [[31, 12, "Video about cameras"]],
    picture: true,
  },
];

const YESTERDAY: readonly Activity[] = [
  {
    from: at(9, 30),
    minutes: 120,
    title: "Planned the week",
    summary: "Wrote down three goals and moved everything else to the next week.",
    category: "Planning",
    app: "docs.team-one.example",
  },
  {
    from: at(14),
    minutes: 45,
    title: "Fixed the clock of the timeline",
    summary: "Times now follow the device that makes the snapshots.",
    detail: "The time zone of the reader was used, which is wrong on a trip.",
    category: "Coding",
    app: "code.team-one.example",
    picture: true,
  },
];

const FOUND: Activity = {
  from: at(14, 20),
  minutes: 15,
  title: "Answered the review",
  summary: "Found by the analysis that you started.",
  category: "Review",
  app: "code.team-one.example",
};

const escape = (value: string): string =>
  value.replace(/[&<>]/gu, (sign) => `&#${sign.codePointAt(0)};`);

/** A drawing in the place of a real snapshot. */
function snapshot(title: string): string {
  const lines = [58, 74, 41, 66, 30, 70, 52]
    .map(
      (width, index) =>
        `<rect x="230" y="${120 + index * 44}" width="${width * 9}" height="14" rx="7"/>`,
    )
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" width="960" height="540">
<rect width="960" height="540" fill="#1f2937"/><rect y="0" width="960" height="40" fill="#111827"/>
<circle cx="22" cy="20" r="6" fill="#f87171"/><circle cx="42" cy="20" r="6" fill="#fbbf24"/><circle cx="62" cy="20" r="6" fill="#34d399"/>
<rect y="40" width="200" height="500" fill="#273449"/><g fill="#64748b">${lines}</g>
<text x="230" y="92" fill="#e5e7eb" font-family="sans-serif" font-size="22">${escape(title.slice(0, 60))}</text></svg>`;
}

/** The day as a timeline, from screen snapshots. The analysis takes about four seconds. */
export function logbookAnswers({ now }: World): Answers {
  const dayKey = (ms: number): string => {
    const date = new Date(ms);
    const two = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  };
  const today = dayKey(now);
  const days = new Map<string, readonly Activity[]>([
    [today, TODAY],
    [dayKey(now - DAY), YESTERDAY],
  ]);
  const titles = new Map<number, string>();
  let paused = false;
  let pendingFrames = 14;
  let analysisEnds = 0;

  const finishAnalysis = () => {
    if (analysisEnds === 0 || Date.now() < analysisEnds) return;
    analysisEnds = 0;
    pendingFrames = 0;
    days.set(today, [...TODAY, FOUND]);
  };

  const status = (): LogbookStatusPayload => {
    finishAnalysis();
    return {
      captureEnabled: true,
      capturePaused: paused,
      captureIntervalSeconds: 30,
      analysisIntervalMinutes: 15,
      retentionDays: 30,
      nodeId: "node-studio-mac",
      nodeName: "Studio Mac",
      lastCaptureAtMs: Date.now() - 12 * SECOND,
      pendingFrames,
      analysisRunning: analysisEnds > 0,
      visionModel: "openai/gpt-5.5",
      visionModelSource: "config",
      today,
      todayCards: days.get(today)?.length ?? 0,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  };

  const dayOf = (params: Params): string => {
    const day = text(params, "day");
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(day)) throw new Refusal("day must be YYYY-MM-DD");
    return day;
  };

  const cardsOf = (day: string): LogbookCardPayload[] => {
    const midnight = new Date(`${day}T00:00:00`).getTime();
    return (days.get(day) ?? []).map((activity, index) => {
      const startMs = midnight + activity.from * MINUTE;
      const id = Number(day.replaceAll("-", "")) * 100 + index;
      titles.set(id, activity.title);
      return {
        id,
        day,
        startMs,
        endMs: startMs + activity.minutes * MINUTE,
        title: activity.title,
        summary: activity.summary,
        detail: activity.detail ?? "",
        category: activity.category,
        appPrimary: activity.app,
        distractions: (activity.distractions ?? []).map(([after, minutes, title]) => ({
          startMs: startMs + after * MINUTE,
          endMs: startMs + (after + minutes) * MINUTE,
          title,
        })),
        keyframeId: activity.picture ? id : undefined,
      };
    });
  };

  const timeline = (day: string): LogbookTimelinePayload => {
    const cards = cardsOf(day);
    const sum = (key: (card: LogbookCardPayload) => string | undefined) => {
      const totals = new Map<string, number>();
      for (const card of cards) {
        const name = key(card);
        if (name) totals.set(name, (totals.get(name) ?? 0) + card.endMs - card.startMs);
      }
      return [...totals].toSorted(([, one], [, other]) => other - one);
    };
    const distractions = cards.flatMap((card) => card.distractions);
    return {
      day,
      cards,
      stats: {
        trackedMs: cards.reduce((total, card) => total + card.endMs - card.startMs, 0),
        distractionMs: distractions.reduce((total, one) => total + one.endMs - one.startMs, 0),
        categories: sum((card) => card.category).map(([category, ms]) => ({ category, ms })),
        apps: sum((card) => card.appPrimary).map(([domain, ms]) => ({ domain, ms })),
      },
    };
  };

  return {
    "logbook.status": status,
    "logbook.timeline": (params) => {
      finishAnalysis();
      return timeline(dayOf(params));
    },
    "logbook.frame": async ({ frameId }) => {
      const title = typeof frameId === "number" ? titles.get(frameId) : undefined;
      if (title === undefined) throw new Refusal("frame not found", "UNAVAILABLE");
      await wait(400);
      return { base64: Buffer.from(snapshot(title)).toString("base64"), format: "svg+xml" };
    },
    "logbook.capture.set": async ({ paused: next }) => {
      if (typeof next !== "boolean") throw new Refusal("paused must be a boolean");
      await wait(500);
      paused = next;
      return status();
    },
    "logbook.analyze.now": () => {
      finishAnalysis();
      if (analysisEnds > 0) return { started: false, reason: "analysis already running" };
      if (pendingFrames === 0) {
        return { started: false, reason: "no unanalyzed activity captured yet" };
      }
      analysisEnds = Date.now() + 4 * SECOND;
      return { started: true };
    },
    "logbook.standup": async (params) => {
      const day = dayOf(params);
      await wait(1200);
      const cards = cardsOf(day);
      if (cards.length === 0) throw new Refusal("no activity recorded for this day", "UNAVAILABLE");
      const done = cards.slice(0, 4).map((card) => `- **${card.category}:** ${card.title}`);
      const next = "- Look at the pictures at 400 pixels";
      return {
        day,
        text: `### Done\n\n${done.join("\n")}\n\n### Next\n\n${next}\n`,
        updatedMs: Date.now(),
      };
    },
    "logbook.ask": async (params) => {
      const day = dayOf(params);
      const question = text(params, "question");
      await wait(900);
      const cards = cardsOf(day);
      const words = question.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
      const card = cards.find(({ title, summary }) =>
        words.some((word) => `${title} ${summary}`.toLowerCase().includes(word)),
      );
      if (!card) return { answer: "The timeline of this day does not say anything about that." };
      const time = new Date(card.startMs).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      });
      return { answer: `At ${time}: ${card.title}. ${card.summary}` };
    },
  };
}
