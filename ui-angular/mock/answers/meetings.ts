import type {
  TranscriptsExportResult,
  TranscriptsGetResult,
  TranscriptsListResult,
  TranscriptsStatusResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  DAY,
  MINUTE,
  optionalText,
  type Params,
  Refusal,
  SECOND,
  text,
  wait,
  type World,
} from "./kit.ts";

type Session = TranscriptsListResult["sessions"][number];
type Summary = NonNullable<TranscriptsGetResult["summary"]>;
type Utterance = NonNullable<TranscriptsGetResult["utterances"]>[number];

const SPEECH: readonly (readonly [string, string])[] = [
  ["Avery", "Two things today: the reader, and what we keep out of it."],
  ["Blair", "The list is too narrow on a phone. I would put it on its own page there."],
  ["Casey", "Agreed. On a wide window it can stay beside the text."],
  ["Avery", "Then we need a way back that keeps the place in the list."],
  ["Blair", "The search has to cover the whole meeting, not only the part that is loaded."],
  ["Casey", "I can measure it with a meeting of two hours."],
  ["Avery", "Good. Casey measures, Blair writes the texts, and we look again on Friday."],
];

/** Meeting notes and transcripts. */
export function meetingAnswers({ now }: World): Answers {
  const iso = (age: number) => new Date(now - age).toISOString();
  const source = { providerId: "discord-voice", accountId: "team", guildId: "guild-20418" };
  const session = (
    name: string,
    title: string,
    startedAgo: number,
    minutes: number,
    more: Partial<Session> = {},
  ): Session => ({
    selector: `${iso(startedAgo).slice(0, 10)}/${name}`,
    sessionId: name,
    title,
    providerId: "discord-voice",
    providerName: "Discord voice",
    source: { ...source, channelId: "design" },
    startedAt: iso(startedAgo),
    stoppedAt: iso(startedAgo - minutes * MINUTE),
    active: false,
    activeSubscription: false,
    utteranceCount: minutes * 3,
    participants: ["Avery", "Blair", "Casey"],
    hasSummary: true,
    summarySource: "model",
    agentId: "main",
    updatedAt: iso(startedAgo - minutes * MINUTE),
    lastUtteranceAt: iso(startedAgo - minutes * MINUTE),
    ...more,
  });
  let sessions: Session[] = [
    session("standup", "Morning standup", 18 * MINUTE, 17, {
      stoppedAt: undefined,
      active: true,
      activeSubscription: true,
      hasSummary: false,
      summarySource: undefined,
      participants: ["Avery", "Blair", "Casey", "Drew", "Emery"],
      source: { ...source, channelId: "standup" },
    }),
    session("design-review", "Design review of the reader", DAY, 42, {
      overview: "The list gets its own page on a phone and stays beside the text on wide windows.",
    }),
    session("planning", "Planning for the next release", 6 * DAY, 70, {
      overview: "Three goals: the reader, faster search, and fewer notifications.",
      participants: ["Avery", "Drew"],
    }),
    session("customer-call", "Call about the import", 9 * DAY, 25, {
      hasSummary: false,
      summarySource: undefined,
      providerId: "google-meet",
      providerName: "Google Meet",
      source: { providerId: "google-meet", meetingUrl: "https://meet.example.test/abc-defg-hij" },
      participants: ["Blair"],
    }),
  ];
  const find = (params: Params): Session => {
    const selector = text(params, "selector");
    const found = sessions.find((entry) => entry.selector === selector);
    if (!found) throw new Refusal(`transcript "${selector}" not found`);
    return found;
  };
  const utterances = (meeting: Session): Utterance[] =>
    Array.from({ length: meeting.utteranceCount }, (_, sequence) => {
      const [speakerLabel, said] = SPEECH[sequence % SPEECH.length] ?? ["Avery", ""];
      const at = Date.parse(meeting.startedAt) + sequence * 20 * SECOND;
      return {
        sequence,
        id: `${meeting.sessionId}-${sequence}`,
        startedAt: new Date(at).toISOString(),
        endedAt: new Date(at + 12 * SECOND).toISOString(),
        speakerLabel,
        text: said,
        final: true,
      };
    });
  function summaryOf(meeting: Session): Summary {
    const overview = meeting.overview ?? "The team agreed on the layout of the reader.";
    const decisions = [
      "The list gets its own page on a phone.",
      "The search covers the whole meeting.",
    ];
    const actionItems = ["Casey measures a meeting of two hours.", "Blair writes the texts."];
    const risks = ["Very long meetings may load slowly."];
    const list = (title: string, items: string[]) =>
      `## ${title}\n\n${items.map((item) => `- ${item}`).join("\n")}\n`;
    return {
      source: "model",
      model: "openai/gpt-5-mini",
      generatedAt: meeting.stoppedAt ?? new Date().toISOString(),
      overview,
      decisions,
      actionItems,
      risks,
      participants: meeting.participants,
      utteranceCount: meeting.utteranceCount,
      markdown: `# ${meeting.title}\n\n## Overview\n\n${overview}\n\n${list("Decisions", decisions)}\n${list("Action items", actionItems)}\n${list("Risks", risks)}`,
    };
  }
  /** Pages of a list. The cursor is the index of the next item. */
  function page<T>(items: readonly T[], params: Params, size: number) {
    const start = Number(optionalText(params, "cursor") ?? 0);
    const end = start + (typeof params.limit === "number" ? params.limit : size);
    return { items: items.slice(start, end), nextCursor: end < items.length ? String(end) : null };
  }

  return {
    "transcripts.status": () => {
      const active = sessions.filter((entry) => entry.active);
      return {
        enabled: true,
        providers: [
          {
            providerId: "discord-voice",
            pluginId: "discord",
            name: "Discord voice",
            availability: "enabled",
            sourceKinds: ["live-audio"],
            canStart: true,
            canStop: true,
            autoStart: { accountId: "optional", guildId: "required", channelId: "required" },
          },
          {
            providerId: "google-meet",
            pluginId: "google-meet",
            name: "Google Meet",
            availability: "enabled",
            sourceKinds: ["posthoc-transcript"],
            canStart: false,
            canImport: true,
          },
        ],
        configuredSources: [
          {
            title: "Morning standup",
            source: { ...source, channelId: "standup" },
            state: "armed",
            activeSelectors: active.map(({ selector }) => selector),
          },
        ],
        active,
        latestTranscript: sessions[0] ?? null,
        omitted: { providers: 0, configuredSources: 0, active: 0 },
      } satisfies TranscriptsStatusResult;
    },
    "transcripts.list": (params) => {
      const query = optionalText(params, "query")?.toLowerCase() ?? "";
      const matches = sessions.filter(
        (entry) =>
          (!params.providerId || entry.providerId === params.providerId) &&
          (!params.agentId || entry.agentId === params.agentId) &&
          (!params.accountId || entry.source.accountId === params.accountId) &&
          (typeof params.startedAfter !== "string" || entry.startedAt >= params.startedAfter) &&
          (typeof params.startedBefore !== "string" || entry.startedAt < params.startedBefore) &&
          `${entry.title} ${entry.overview ?? ""} ${entry.participants.join(" ")}`
            .toLowerCase()
            .includes(query),
      );
      const { items, nextCursor } = page(matches, params, 50);
      return { sessions: items, nextCursor } satisfies TranscriptsListResult;
    },
    "transcripts.get": (params) => {
      const meeting = find(params);
      const summary = meeting.hasSummary ? { summary: summaryOf(meeting) } : {};
      if (params.includeUtterances !== true) {
        return { session: meeting, ...summary, nextCursor: null } satisfies TranscriptsGetResult;
      }
      const query = optionalText(params, "query")?.toLowerCase() ?? "";
      const said = utterances(meeting).filter((entry) => entry.text.toLowerCase().includes(query));
      const { items, nextCursor } = page(said, params, 100);
      return {
        session: meeting,
        ...summary,
        utterances: items,
        nextCursor,
      } satisfies TranscriptsGetResult;
    },
    "transcripts.summarize": async (params) => {
      const meeting = find(params);
      await wait(1200);
      const summarized: Session = { ...meeting, hasSummary: true, summarySource: "model" };
      sessions = sessions.map((entry) => (entry === meeting ? summarized : entry));
      return { session: summarized, summary: summaryOf(summarized) };
    },
    "transcripts.export": (params) => {
      const meeting = find(params);
      const markdown = params.format !== "jsonl";
      const said = utterances(meeting);
      const content = markdown
        ? `${summaryOf(meeting).markdown}\n## Transcript\n\n${said.map((entry) => `- ${entry.speakerLabel}: ${entry.text}`).join("\n")}\n`
        : `${said.map((entry) => JSON.stringify(entry)).join("\n")}\n`;
      const data = Buffer.from(content);
      return {
        selector: meeting.selector,
        filename: `${meeting.sessionId}.${markdown ? "md" : "jsonl"}`,
        mimeType: markdown ? "text/markdown" : "application/x-ndjson",
        encoding: "base64",
        data: data.toString("base64"),
        sizeBytes: data.byteLength,
      } satisfies TranscriptsExportResult;
    },
  };
}
