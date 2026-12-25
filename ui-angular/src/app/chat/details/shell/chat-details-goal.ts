import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow, SessionGoal } from "@ui/api/types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatGoalsOptionalEnglish } from "@ui/i18n/locales/en-chat-goals-optional.ts";
import type {
  ChatGoalActionHandler,
  ChatGoalDraft,
  ChatGoalPending,
} from "@ui/lib/chat/chat-types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { formatGoalRunStateLabel } from "@ui/pages/chat/chat-goals.ts";
import type { CustomDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import {
  ChatGoalActions,
  ChatGoalBody,
  ChatGoalMetrics,
  createGoalActions,
} from "../../questions-approvals/questions/goal";
import { retainWhile } from "./details-snapshot";
import { GoalEdit } from "./goal-edit";

registerEnglishCatalog(registerChatGoalsOptionalEnglish);

/** What the composer gives the page about the goal, besides the goal itself. */
export type ChatDetailsGoalBinding = {
  readonly sessionId?: string;
  readonly connected: boolean;
  readonly canAct: boolean;
  readonly resumeBusy?: boolean;
  readonly pending?: ChatGoalPending;
  readonly onGoalAction?: ChatGoalActionHandler;
  readonly onGoalSubmit?: (draft: ChatGoalDraft, submissionAction?: Event) => Promise<boolean>;
  readonly getGoalSubmitError?: () => string | null | undefined;
};

export type ChatDetailsGoalProps = ChatDetailsGoalBinding & {
  readonly goal?: SessionGoal;
  readonly goalRunState?: GatewaySessionRow["goalRunState"];
  readonly presented: boolean;
  readonly onScrollPortRef?: (element: HTMLElement) => void | (() => void);
};

/** The goal of the session as a page of the details on a phone. */
@Component({
  selector: "app-chat-details-goal",
  imports: [
    ChatGoalActions,
    ChatGoalBody,
    ChatGoalMetrics,
    PanelEmptyState,
    SessionRunSpinner,
    TranslatePipe,
  ],
  template: `
    @let goal = props().goal;
    <div class="chat-details-goal" [attr.aria-busy]="!!props().pending">
      <div #body class="chat-details-goal__body">
        @if (editError(); as error) {
          <p class="chat-details-goal__error" role="alert">{{ error }}</p>
        }
        @if (goal) {
          @if (goal.status === "active" && !resuming()) {
            <div role="status" class="agent-chat__goal-detail-note">{{ runState() }}</div>
          }
          <app-chat-goal-body [goal]="goal" [resuming]="resuming()" />
        } @else {
          <app-panel-empty-state
            presentation="mobile"
            description=""
            [icon]="icon"
            [heading]="'chat.goals.empty' | t"
          />
        }
      </div>
      <div class="chat-details-goal__tools">
        @if (goal) {
          <div class="chat-details-goal__capsule chat-details-goal__metrics">
            <app-chat-goal-metrics [goal]="goal" [live]="props().presented" />
          </div>
        }
        @if (resuming() || (goal && canAct() && props().onGoalAction)) {
          <div class="chat-details-goal__capsule chat-details-goal__actions">
            @if (resuming()) {
              <span
                class="chat-details-goal__pending"
                role="status"
                [attr.aria-label]="'chat.goals.resuming' | t"
              >
                <span class="session-run-spinner" aria-hidden="true"></span>
              </span>
            }
            @if (goal) {
              <app-chat-goal-actions [actions]="actions" />
            }
          </div>
        }
      </div>
    </div>
  `,
  styleUrl: "./styles/goal.css",
  // The text and the buttons of the goal are parts of other components.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsGoal {
  readonly props = input.required<ChatDetailsGoalProps>();

  protected readonly icon = iconData.target;
  private readonly dialogs = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  private readonly identity = computed(() =>
    JSON.stringify([this.props().sessionId, this.props().goal?.id]),
  );
  private editing: { identity: string; dialog: CustomDialogRef<void, GoalEdit> } | undefined;
  private readonly failure = signal<{ identity: string; message: string } | undefined>(undefined);

  protected readonly canAct = computed(() => {
    const { presented, connected, canAct, sessionId, pending } = this.props();
    return presented && connected && canAct && Boolean(sessionId) && !pending;
  });
  protected readonly resuming = computed(() => {
    const { pending, goal } = this.props();
    return pending?.action === "resume" && pending.goalId === goal?.id;
  });
  protected readonly runState = computed(() => formatGoalRunStateLabel(this.props().goalRunState));
  protected readonly editError = computed(() => {
    const failure = this.failure();
    return this.props().presented && failure?.identity === this.identity()
      ? failure.message
      : undefined;
  });
  protected readonly actions = createGoalActions(
    computed(() => {
      const { goal, sessionId, resumeBusy, onGoalAction, onGoalSubmit } = this.props();
      return goal
        ? {
            goal,
            sessionId,
            canAct: this.canAct(),
            resumeBusy,
            resuming: this.resuming(),
            onGoalAction,
            onGoalEdit: onGoalSubmit && ((edited: SessionGoal) => this.edit(edited)),
          }
        : null;
    }),
  );

  constructor() {
    retainWhile(() => {
      const register = this.props().onScrollPortRef;
      const element = this.body().nativeElement;
      return register && (() => register(element));
    });
    // The dialog belongs to this goal of this session, as long as it is on screen.
    effect(() => {
      const owner = this.props().presented ? this.identity() : undefined;
      if (this.editing && this.editing.identity !== owner) {
        const { dialog } = this.editing;
        untracked(() => dialog.abort());
      }
    });
  }

  private edit(goal: SessionGoal): void {
    if (this.editing || !this.canAct() || !this.props().onGoalSubmit) {
      return;
    }
    const identity = this.identity();
    const { sessionId } = this.props();
    this.failure.set(undefined);
    const edit = new GoalEdit(goal.objective, async (objective) => {
      const current = this.props();
      if (dialog.settled() || current.sessionId !== sessionId || current.goal?.id !== goal.id) {
        return t("chat.goals.sessionChanged");
      }
      if (!current.connected) {
        return t("chat.goals.offline");
      }
      if (current.pending) {
        return t("chat.goals.actionPending");
      }
      if (
        !sessionId ||
        !this.canAct() ||
        current.goal.status === "complete" ||
        !current.onGoalSubmit
      ) {
        return t("chat.goals.editUnavailable");
      }
      const saved = await current.onGoalSubmit({
        action: "edit",
        sessionId,
        goalId: goal.id,
        objective,
      });
      return saved ? null : (this.props().getGoalSubmitError?.() ?? t("chat.goals.editFailed"));
    });
    const dialog = this.dialogs.openCustom<void, GoalEdit>({
      label: t("chat.goals.edit"),
      content: { load: () => import("./goal-edit-dialog").then((file) => file.GoalEditDialog) },
      data: edit,
      cancelValue: undefined,
      canCancel: () => !edit.pending(),
      destroyRef: this.destroyRef,
    });
    const editing = { identity, dialog };
    this.editing = editing;
    dialog.result
      .catch((error: unknown) => this.failure.set({ identity, message: formatUiError(error) }))
      .finally(() => {
        if (this.editing === editing) {
          this.editing = undefined;
        }
      });
  }
}
