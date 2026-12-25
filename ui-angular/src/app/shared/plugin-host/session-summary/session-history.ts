import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  type OnInit,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { createSessionProjection, reduceSessionProjection } from "@openclaw/gateway-client/browser";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { AgentsListResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { AgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { formatDateTimeMs, formatTimeMs } from "@ui/lib/reactive/format.ts";
import {
  readSessionProgressCard,
  sessionProgressCardsForGateway,
  type SessionProgressCardStore,
} from "@ui/lib/session-progress-cards.ts";
import { createSessionEventRefreshCoordinator } from "@ui/lib/sessions/event-refresh-coordinator.ts";
import { readSessionChangedEvent } from "@ui/lib/sessions/reconcile.ts";
import { uiSessionEventMatches } from "@ui/lib/sessions/session-key.ts";
import type {
  ChatHistoryResponse,
  ChatHistoryResult,
} from "@ui/pages/chat/chat-history-snapshot.ts";
import { ChatAuthorAvatar } from "../../../chat/messages/bubble/chat-author-avatar";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { MarkdownView } from "../../content-views/markdown-view";
import { AgentAvatar } from "../../identity/agent-avatar";
import { SessionProgressCard } from "../../session-view/progress";
import { Button } from "../../ui/button";
import { iconFor } from "../../ui/icons";
import { SUMMARY_LENGTH, type SummaryMessage, summarizeMessages } from "./session-messages";

export type SummaryScope = {
  readonly gateway: ApplicationGateway;
  readonly client: NonNullable<ApplicationGateway["snapshot"]["client"]>;
  readonly revision: number;
  /** Ends with the connection. */
  readonly signal: AbortSignal;
  readonly session: BoardGetParams;
};

type Progress = ReturnType<typeof readSessionProgressCard>;

/** The last messages and the progress of one session on one connection. */
@Component({
  selector: "app-plugin-session-history",
  imports: [
    AgentAvatar,
    Button,
    ChatAuthorAvatar,
    IconDirective,
    MarkdownView,
    SessionProgressCard,
    TranslatePipe,
  ],
  template: `
    @if (progress().error || progress().card !== null) {
      <section class="plugin-session-summary__progress">
        @if (progressLoading()) {
          <p>{{ "sessionProgressCard.widgetLoading" | t }}</p>
        } @else if (progress().error) {
          <p role="alert">{{ "sessionProgressCard.widgetUnavailable" | t }}</p>
        } @else {
          @let info = sessionInfo();
          <app-session-progress-card
            placement="board"
            [card]="progress().card"
            [sessionStatus]="info?.status"
            [startedAt]="info?.startedAt"
            [endedAt]="info?.endedAt"
            [hasActiveRun]="info?.hasActiveRun === true"
            [runtime]="{
              hasActiveSubagentRun: info?.hasActiveSubagentRun,
              known: infoKnown() && !!info,
              connected: true,
              lastRunError: info?.lastRunError,
            }"
          />
        }
      </section>
    }
    <section
      #historySection
      class="plugin-session-summary__history"
      tabindex="-1"
      [attr.aria-label]="'pluginUi.sessionRecentMessages' | t"
    >
      <h3>{{ "pluginUi.sessionRecentMessages" | t }}</h3>
      @if (failed()) {
        <p role="alert">{{ "pluginUi.sessionHistoryUnavailable" | t }}</p>
      } @else if (!history()) {
        <p>{{ "common.loading" | t }}</p>
      } @else {
        @for (message of messages(); track $index) {
          <article class="plugin-session-summary__message">
            <header class="plugin-session-summary__message-header">
              <span class="plugin-session-summary__avatar">
                @if (message.sender; as sender) {
                  <app-chat-author-avatar [sender]="sender" />
                } @else if (message.agent; as agent) {
                  <openclaw-agent-avatar [option]="agent" [identity]="identityOf(message)" />
                } @else {
                  <span class="plugin-session-summary__unknown" aria-hidden="true">
                    <svg [appIcon]="message.role === 'user' ? people : bot"></svg>
                  </span>
                }
              </span>
              <strong class="plugin-session-summary__role">{{ message.label }}</strong>
              @if (message.time; as time) {
                <time [attr.datetime]="time.toISOString()" [attr.title]="formatDate(time)">{{
                  formatTime(time)
                }}</time>
              }
            </header>
            <app-markdown-view variant="document" [source]="message.text" />
          </article>
        } @empty {
          <p>{{ "pluginUi.sessionHistoryEmpty" | t }}</p>
        }
      }
    </section>
    @if (failed() || progress().error || retrying()) {
      <button
        #retryButton
        appButton
        type="button"
        kind="secondary"
        size="sm"
        [busy]="retrying()"
        [attr.aria-disabled]="retrying() ? 'true' : null"
        (click)="retry()"
      >
        {{ "common.retry" | t }}
      </button>
    }
  `,
  host: { class: "plugin-session-summary" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSessionHistory implements OnInit {
  /** Never changes: another session or connection gets another component. */
  readonly scope = input.required<SummaryScope>();
  readonly agents = input.required<AgentsListResult["agents"]>();
  readonly agentIdentity = input.required<AgentIdentityCapability | null>();

  protected readonly people = iconFor("users");
  protected readonly bot = iconFor("bot");
  protected readonly history = signal<ChatHistoryResult | null>(null);
  protected readonly failed = signal(false);
  /** The button stays meanwhile, and keeps the focus. */
  protected readonly retrying = signal(false);
  protected readonly sessionInfo = signal<ChatHistoryResult["sessionInfo"]>(undefined);
  protected readonly infoKnown = signal(false);
  protected readonly progress = signal<Progress>(readSessionProgressCard(undefined, undefined), {
    equal: sameProgress,
  });
  /** Also while a failed read is tried again. */
  protected readonly progressLoading = computed(() => {
    const { card, completion, error } = this.progress();
    return card === undefined && (completion !== undefined || !error);
  });
  private readonly identityRevision = signal(0);
  protected readonly messages = computed(() =>
    summarizeMessages(this.history()?.messages ?? [], this.scope().session, this.agents()),
  );

  private readonly retryButton = viewChild("retryButton", { read: ElementRef<HTMLElement> });
  private readonly historySection = viewChild.required<ElementRef<HTMLElement>>("historySection");
  private readonly destroyRef = inject(DestroyRef);
  private readonly refreshes = createSessionEventRefreshCoordinator({
    active: true,
    refresh: () => this.refresh(),
  });
  private progressStore: SessionProgressCardStore | undefined;
  private progressRead: Promise<unknown> | undefined;
  private cursor: string | undefined;
  private alive = true;

  constructor() {
    effect((onCleanup) => {
      const identities = this.agentIdentity();
      untracked(() => this.hydrateIdentities());
      const stop = identities?.subscribe(() => {
        this.identityRevision.update((value) => value + 1);
        this.hydrateIdentities();
      });
      onCleanup(() => stop?.());
    });
    this.destroyRef.onDestroy(() => {
      this.alive = false;
      this.refreshes.dispose();
    });
  }

  ngOnInit(): void {
    this.watchProgress();
    const { gateway, session } = this.scope();
    const stop = gateway.subscribeEvents((event) => {
      if (event.event !== "sessions.changed" && event.event !== "session.message") {
        return;
      }
      const changed = readSessionChangedEvent(event.payload);
      if (event.event === "sessions.changed" && changed?.reason === "activity-summary") {
        return;
      }
      const owner = {
        ...gateway.snapshot,
        sessionKey: session.sessionKey,
        assistantAgentId: session.agentId ?? gateway.snapshot.assistantAgentId,
      };
      if (
        changed &&
        this.isCurrent() &&
        uiSessionEventMatches(owner, changed.key, changed.agentId)
      ) {
        this.refreshes.schedule();
      }
    });
    this.destroyRef.onDestroy(stop);
    this.refreshes.scheduleRetry(0);
  }

  protected retry(): void {
    if (this.retrying()) {
      return;
    }
    this.retrying.set(true);
    this.progressRead = this.progressStore?.load(this.scope().session).catch(() => undefined);
    this.refreshes.scheduleRetry(0);
  }

  protected identityOf(message: SummaryMessage) {
    this.identityRevision();
    return this.agentIdentity()?.get(message.agent?.value) ?? null;
  }

  protected formatDate(time: Date): string {
    return formatDateTimeMs(time.getTime());
  }

  protected formatTime(time: Date): string {
    return formatTimeMs(time.getTime(), { hour: "numeric", minute: "2-digit" });
  }

  private isCurrent(): boolean {
    const { gateway, client, revision, signal } = untracked(this.scope);
    return (
      this.alive &&
      !signal.aborted &&
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.connectionRevision === revision
    );
  }

  private watchProgress(): void {
    const { gateway, session } = this.scope();
    const store = sessionProgressCardsForGateway(gateway);
    this.progressStore = store;
    const read = () => this.progress.set(readSessionProgressCard(store, session));
    const owner = {};
    const stop = store.subscribe(read);
    store.watch(owner, [session], { admitAutomaticRead: () => this.isCurrent() });
    read();
    this.destroyRef.onDestroy(() => {
      store.unwatch(owner);
      stop();
    });
  }

  private async refresh(): Promise<void> {
    if (!this.isCurrent()) {
      return;
    }
    await this.read();
    if (this.retrying()) {
      await this.progressRead;
      this.endRetry();
    }
  }

  private endRetry(): void {
    if (!this.alive) {
      return;
    }
    const button = this.retryButton()?.nativeElement;
    if (button?.matches(":focus") && !this.failed() && !this.progress().error) {
      this.historySection().nativeElement.focus({ preventScroll: true });
    }
    this.retrying.set(false);
  }

  private async read(): Promise<void> {
    this.infoKnown.set(false);
    this.failed.set(false);
    try {
      const history = await this.readHistory();
      if (history) {
        this.cursor = history.deltaCursor;
        this.history.set(history);
        this.sessionInfo.set(history.sessionInfo);
        this.infoKnown.set(true);
        this.hydrateIdentities();
      }
    } catch {
      if (this.isCurrent()) {
        this.failed.set(true);
      }
    }
  }

  private async readHistory(): Promise<ChatHistoryResult | null> {
    const { client, session } = this.scope();
    const request = (cursor?: string) =>
      client.request<ChatHistoryResponse>("chat.history", {
        ...session,
        cursor,
        toolResultMaxChars: 2_000,
        limit: SUMMARY_LENGTH,
        maxChars: 12_000,
      });
    let previous = this.history();
    let result = await request(this.cursor);
    if (!this.isCurrent()) {
      return null;
    }
    if ("kind" in result && result.kind === "reset") {
      this.cursor = undefined;
      previous = null;
      result = await request();
      if (!this.isCurrent()) {
        return null;
      }
    }
    if (!("kind" in result)) {
      return { ...result, messages: result.messages?.slice(-SUMMARY_LENGTH) };
    }
    if (result.kind === "reset") {
      throw new Error("History tail returned a reset");
    }
    let projection = createSessionProjection({}, previous?.messages ?? []);
    for (const envelope of result.messages) {
      if (isRecord(envelope)) {
        projection = reduceSessionProjection(projection, {
          type: "messagePersisted",
          message: envelope.message,
          envelope,
        });
      }
    }
    return { ...result, messages: projection.messages.slice(-SUMMARY_LENGTH) };
  }

  private hydrateIdentities(): void {
    if (!this.isCurrent()) {
      return;
    }
    const ids = untracked(this.messages).flatMap(({ sender, agent }) =>
      !sender && agent ? [agent.value] : [],
    );
    void untracked(this.agentIdentity)?.ensure(ids);
  }
}

function sameProgress(previous: Progress, next: Progress): boolean {
  return (
    previous.card === next.card &&
    previous.completion === next.completion &&
    previous.lifetime === next.lifetime &&
    previous.error === next.error &&
    previous.refreshState === next.refreshState
  );
}
