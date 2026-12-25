import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import type { SessionObserverDigest } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import { pickFreshestObserverDigest } from "@ui/lib/observer-digest.ts";
import { isSessionObserverDigest } from "@ui/lib/protocol-validators.generated/activity.js";
import {
  areUiSessionKeysEquivalent,
  normalizeAgentId,
  resolveUiSessionRowAgentId,
} from "@ui/lib/sessions/session-key.ts";
import type { DetailsSubagent } from "@ui/pages/chat/chat-details-snapshot.ts";
import type { ChatSubagentActivity as ChatSubagentActivityRow } from "@ui/pages/chat/chat-subagent-wait.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { SubagentActivity } from "./subagent-activity";

type DigestOwner = {
  readonly sessionKey?: unknown;
  readonly runId?: unknown;
  readonly agentId?: unknown;
  readonly sessionId?: unknown;
  readonly lifecycleRevision?: unknown;
};

/** True for the run that a row shows, and not for an earlier run or life of the same session. */
function matchesRun(row: ChatSubagentActivityRow, digest: DigestOwner): boolean {
  const { session } = row;
  return (
    row.status === "running" &&
    typeof digest.sessionKey === "string" &&
    areUiSessionKeysEquivalent(row.key, digest.sessionKey) &&
    typeof digest.runId === "string" &&
    session.activeRunIds?.includes(digest.runId) === true &&
    (typeof digest.agentId !== "string" ||
      normalizeAgentId(digest.agentId) === resolveUiSessionRowAgentId(session, "")) &&
    (!digest.sessionId || digest.sessionId === session.sessionId) &&
    (!digest.lifecycleRevision || digest.lifecycleRevision === session.lifecycleRevision)
  );
}

type Digests = ReadonlyMap<string, SessionObserverDigest>;
const NONE: Digests = new Map();

/** The subagents of a session. Follows what the running ones report while they work. */
@Component({
  selector: "app-chat-subagent-activity-live",
  imports: [SubagentActivity],
  template: `
    <app-subagent-activity
      [rows]="liveRows()"
      [presentation]="presentation()"
      [onOpenSubagent]="onOpenSubagent()"
      [onOpenSession]="onOpenSession()"
      [limit]="limit()"
    />
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentActivityLive {
  readonly rows = input.required<readonly ChatSubagentActivityRow[]>();
  readonly presentation = input<readonly DetailsSubagent[]>();
  readonly onOpenSubagent = input<(key: string) => void>();
  readonly onOpenSession = input<(key: string) => void>();
  readonly limit = input<number>();

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly digests = signal(NONE);

  protected readonly liveRows = computed(() => {
    const digests = this.digests();
    return this.rows().map((row): ChatSubagentActivityRow => {
      const live = digests.get(row.key);
      const stored = row.session.observerDigest;
      const digest = pickFreshestObserverDigest(
        live && matchesRun(row, live) ? live : undefined,
        stored?.runId && row.session.activeRunIds?.includes(stored.runId) ? stored : undefined,
      );
      return {
        ...row,
        activity: digest?.headline.trim() || row.activity,
        progress:
          live && digest === live && live.planProgress?.total ? live.planProgress : undefined,
      };
    });
  });

  constructor() {
    // A digest of a run that ended must not come back when the session starts another run.
    effect(() => {
      const rows = this.rows();
      this.digests.update((digests) => {
        const kept = [...digests].filter(([key, digest]) =>
          rows.some((row) => row.key === key && matchesRun(row, digest)),
        );
        return kept.length === digests.size ? digests : new Map(kept);
      });
    });
    effect((onCleanup) => {
      const gateway = this.context?.gateway;
      if (!gateway) {
        return;
      }
      onCleanup(untracked(() => this.follow(gateway)));
    });
  }

  private follow(gateway: ApplicationContext["gateway"]): () => void {
    let connection = gateway.snapshot.hello;
    const stop = gateway.subscribe(() => {
      if (connection !== gateway.snapshot.hello) {
        connection = gateway.snapshot.hello;
        this.digests.set(NONE);
      }
    });
    const stopEvents = gateway.subscribeEvents((event: GatewayEventFrame) => {
      if (
        event.event !== "session.observer" ||
        !connection ||
        connection !== gateway.snapshot.hello ||
        !isSessionObserverDigest(event.payload)
      ) {
        return;
      }
      const digest = event.payload;
      const row = untracked(this.rows).find((candidate) => matchesRun(candidate, digest));
      if (
        row &&
        pickFreshestObserverDigest(untracked(this.digests).get(row.key), digest) === digest
      ) {
        this.digests.update((digests) => new Map(digests).set(row.key, digest));
      }
    });
    return () => {
      stop();
      stopEvents();
    };
  }
}
