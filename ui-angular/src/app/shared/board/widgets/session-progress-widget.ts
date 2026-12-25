import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { BoardGetParams, ProgressCardGetParams } from "@openclaw/gateway-protocol";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  readSessionProgressCard,
  resolveSessionProgressCardTarget,
  sessionProgressCardsForGateway,
} from "@ui/lib/session-progress-cards.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SessionProgressCard } from "../../session-view/progress/session-progress-card";
import { Button } from "../../ui/button";
import { InlineAlert } from "../../ui/inline-alert";
import { injectBoardApplication } from "../application";
import { createSessionRuntime, type SessionRuntimeScope } from "./session-runtime";

registerEnglishCatalog(registerSessionProgressEnglish);

/** The session that the widget names, or the one that has the board. */
function resolveSessionTarget(
  widget: BoardWidget | undefined,
  boardSession: BoardGetParams,
): ProgressCardGetParams {
  const value = widget?.props?.["sessionKey"];
  const key = typeof value === "string" ? value.trim() : "";
  return key
    ? { sessionKey: key, agentId: parseAgentSessionKey(key)?.agentId ?? boardSession.agentId }
    : boardSession;
}

const sameTarget = (left: ProgressCardGetParams, right: ProgressCardGetParams) =>
  left.sessionKey === right.sessionKey && left.agentId === right.agentId;

/**
 * The widget `session:progress`: what an agent says about its work, and whether it is at work.
 * Port of ui/src/lib/board/widgets/session-progress.tsx.
 */
@Component({
  selector: "openclaw-session-progress-widget",
  imports: [Button, InlineAlert, SessionProgressCard, TranslatePipe],
  template: `
    @let card = progress().card;
    @let failure = progress().error;
    @let state = runtime.state();
    @if (failure) {
      @if (card) {
        <app-inline-alert tone="info" role="alert" data-test-id="session-progress-error">
          {{ errorKey() | t }}
          @if (failure === "unavailable") {
            <button
              data-alert-action
              appButton
              type="button"
              kind="tertiary"
              size="sm"
              (click)="reload()"
            >
              {{ "common.retry" | t }}
            </button>
          }
        </app-inline-alert>
      } @else {
        <div
          class="board-widget__plugin-loading"
          data-test-id="session-progress-error"
          role="alert"
        >
          <span>{{ errorKey() | t }}</span>
          @if (failure === "unavailable") {
            <button appButton type="button" kind="tertiary" size="sm" (click)="reload()">
              {{ "common.retry" | t }}
            </button>
          }
        </div>
      }
    }
    @if (card) {
      <app-session-progress-card
        placement="board"
        [card]="card"
        [sessionStatus]="state.row?.status"
        [startedAt]="state.row?.startedAt"
        [endedAt]="state.row?.endedAt"
        [hasActiveRun]="hasActiveRun()"
        [runtime]="{
          hasActiveSubagentRun: state.row?.hasActiveSubagentRun,
          known: state.row !== undefined && !state.unavailable && !state.reading,
          connected: connected(),
          lastRunError: state.row?.lastRunError,
        }"
        [presented]="active()"
      />
    } @else if (!failure) {
      <p class="board-widget__plugin-loading">
        {{
          (card === null ? "sessionProgressCard.widgetEmpty" : "sessionProgressCard.widgetLoading")
            | t
        }}
      </p>
    }
    @if (state.unavailable) {
      <button
        appButton
        type="button"
        kind="tertiary"
        size="sm"
        data-test-id="session-progress-runtime-retry"
        [attr.title]="'sessionProgressCard.runtime.unknown' | t"
        [disabled]="state.reading"
        (click)="runtime.retry()"
      >
        {{ "common.retry" | t }}
      </button>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionProgressWidget {
  readonly widget = input<BoardWidget>();
  readonly session = input<BoardGetParams>({ sessionKey: "" });
  readonly active = input(true);

  private readonly application = injectBoardApplication();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly connected = computed(
    () => this.application.gateway()?.phase === "connected",
  );

  private readonly target = computed(() => resolveSessionTarget(this.widget(), this.session()), {
    equal: sameTarget,
  });
  private readonly store = computed(() => {
    const { context } = this.application;
    return this.active() && this.target().sessionKey && context
      ? sessionProgressCardsForGateway(context.gateway)
      : undefined;
  });
  private readonly progressScope = computed(
    () => {
      const snapshot = this.application.gateway();
      return {
        store: this.store(),
        target: this.target(),
        client: snapshot?.client,
        hello: snapshot?.hello,
      };
    },
    { equal: sameScope },
  );
  protected readonly progress = ownerSignal(this.progressScope, {
    read: ({ store, target }) => readSessionProgressCard(store, target),
    subscribe: ({ store, target, client, hello }, notify) => {
      if (!store) {
        return undefined;
      }
      const owner = {};
      const stop = store.subscribe(notify);
      store.watch(owner, [target], {
        admitAutomaticRead: () => {
          const snapshot = this.application.context?.gateway.snapshot;
          return (
            this.shown() &&
            sameTarget(this.target(), target) &&
            snapshot?.client === client &&
            snapshot?.hello === hello
          );
        },
      });
      return () => {
        store.unwatch(owner);
        stop();
      };
    },
    equal: (previous, next) =>
      previous.card === next.card &&
      previous.completion === next.completion &&
      previous.lifetime === next.lifetime &&
      previous.error === next.error &&
      previous.refreshState === next.refreshState,
  });
  protected readonly errorKey = computed(() =>
    this.progress().error === "access-denied"
      ? "sessionProgressCard.widgetAccessDenied"
      : "sessionProgressCard.widgetUnavailable",
  );

  private readonly runtimeScope = computed(
    (): SessionRuntimeScope => {
      const snapshot = this.application.gateway();
      const { agentId, sessionKey } = resolveSessionProgressCardTarget(
        snapshot ?? {},
        this.target(),
      );
      return {
        sessionKey,
        agentId,
        active: this.connected() && this.active() && Boolean(this.target().sessionKey),
        client: snapshot?.client,
        connectionRevision: this.application.connectionRevision(),
      };
    },
    { equal: sameScope },
  );
  protected readonly runtime = createSessionRuntime(
    this.application.context,
    this.runtimeScope,
    () => this.shown(),
  );
  protected readonly hasActiveRun = computed(() =>
    isSessionRunStateActive(this.runtime.state().row ?? {}),
  );

  constructor() {
    // The store forgets its cards with its last listener, also between two sessions.
    effect((onCleanup) => {
      const stop = this.store()?.subscribe(() => {});
      onCleanup(() => stop?.());
    });
  }

  protected reload(): void {
    void this.store()
      ?.load(this.target())
      .catch(() => undefined);
  }

  private shown(): boolean {
    return this.host.isConnected && untracked(this.active);
  }
}
