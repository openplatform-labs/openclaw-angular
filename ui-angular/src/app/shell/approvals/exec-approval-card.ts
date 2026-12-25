import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import {
  approvalReviewPath,
  formatApprovalDecisionShortcut,
  summarizeApprovalScopeLabel,
} from "@ui/app/approval-presentation.ts";
import {
  canDecideApproval,
  type ExecApprovalDecision,
  type ExecApprovalRequest,
} from "@ui/app/exec-approval.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { KEYBOARD_SHORTCUT_COMBOS } from "@ui/lib/keyboard-shortcut-contract.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { ModalActions } from "../../shared/dialogs/modal-actions";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { Kbd } from "../../shared/ui/kbd";
import { restoreLostFocus } from "../updates/lost-focus";
import { ApprovalAgentAvatar, createApprovalAgentLabel } from "./approval-agent";
import { ApprovalCountdown, createApprovalTime } from "./approval-countdown";
import { createApprovalDecisionPresentation } from "./approval-decision-presentation";
import {
  approvalCardDecisions,
  approvalDecisionLabel,
  approvalTitle,
  needsReviewPage,
} from "./approval-decisions";
import {
  ApprovalTurnLabel,
  ExecApprovalBody,
  MobileExecApprovalBody,
  PluginApprovalBody,
} from "./exec-approval-content";

registerEnglishCatalog(registerApprovalsEnglish);

export type ApprovalDecisionHandler = (
  approvalId: string,
  decision: ExecApprovalDecision,
) => unknown;

export type ExecApprovalCardProps = {
  readonly approval: ExecApprovalRequest;
  /** The session that asks, when it is another one than the one on screen. */
  readonly sourceSession?: GatewaySessionRow;
  readonly currentSessionKey?: string;
  readonly nodeDisplayName?: string;
  readonly busy: boolean;
  readonly connected: boolean;
  /** This person may decide every request, not only those with `canDecide`. */
  readonly canGrant: boolean;
  readonly error: string | null;
  /** `modal` is for ExecApproval: it also shows the shortcuts, which only the dialog handles. */
  readonly variant: "inline" | "modal";
  readonly presentation?: "mobile";
  readonly queueCount?: number;
  readonly pendingCount?: number;
  readonly onOpenPending?: (opener: HTMLButtonElement) => void;
  /** The other requests, below this one. */
  readonly pendingQueue?: TemplateRef<unknown>;
  /** A promise keeps the card busy until it settles. */
  readonly onDecision: ApprovalDecisionHandler;
};

type DecisionButton = {
  readonly decision: ExecApprovalDecision;
  readonly label: string;
  readonly title: string;
  readonly kind: "primary" | "tertiary" | "ghost" | "danger";
  readonly review: boolean;
  readonly shortcut: boolean;
};

const WARNING = new Set(["warning", "warn"]);
const DANGER = new Set(["danger", "critical", "error"]);

/**
 * One request of an agent, a plugin or the system agent, with its decisions. Nothing in it takes
 * the focus by itself, and a new request takes the focus away from the buttons, so that Enter never
 * decides something that nobody has read.
 */
@Component({
  selector: "openclaw-exec-approval-card",
  imports: [
    ApprovalAgentAvatar,
    ApprovalCountdown,
    ApprovalTurnLabel,
    Button,
    ExecApprovalBody,
    IconDirective,
    Kbd,
    MobileExecApprovalBody,
    ModalActions,
    NgTemplateOutlet,
    PluginApprovalBody,
    TranslatePipe,
  ],
  templateUrl: "./exec-approval-card.html",
  styleUrls: [
    "./styles/exec-approval-text.css",
    "./styles/exec-approval-card.css",
    "./styles/exec-approval-command.css",
    "./styles/exec-approval-mobile.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecApprovalCard {
  readonly props = input<ExecApprovalCardProps>();

  private readonly window = inject(DOCUMENT).defaultView;
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly presentation = createApprovalDecisionPresentation();
  private readonly pendingDecision = signal<ExecApprovalDecision | undefined>(undefined);
  private readonly heading = viewChild<ElementRef<HTMLElement>>("heading");
  private readonly agentLabel = createApprovalAgentLabel();
  /** A decision of this card is on its way. */
  readonly deciding = this.presentation.deciding;

  protected readonly modifiedEnter = KEYBOARD_SHORTCUT_COMBOS.modifiedEnter;
  protected readonly terminalIcon = iconFor("terminal");
  protected readonly lockIcon = iconFor("lock");

  protected readonly approval = computed(() => this.props()?.approval);
  protected readonly modal = computed(() => this.props()?.variant === "modal");
  protected readonly command = computed(() => this.approval()?.kind === "exec");
  protected readonly mobile = computed(
    () => this.props()?.presentation === "mobile" && !this.modal() && this.command(),
  );
  protected readonly canGrant = computed(() => {
    const props = this.props();
    return props !== undefined && canDecideApproval(props.approval, props.canGrant);
  });
  private readonly now = createApprovalTime(() => this.approval()?.expiresAtMs);
  protected readonly blocked = computed(() => {
    const props = this.props();
    return (
      !props?.connected || props.busy || this.deciding() || props.approval.expiresAtMs <= this.now()
    );
  });
  /** The gateway refused, because of what this person may do. */
  protected readonly grantError = computed(
    () => !this.canGrant() && this.props()?.error === t("execApproval.reviewOnly"),
  );
  protected readonly decisionError = computed(() => {
    const { error, connected } = this.props() ?? {};
    const offline = !connected && error === t("sessionsView.actionRequiresConnection");
    return error && !this.grantError() && !offline ? error : undefined;
  });
  protected readonly severity = computed(() => {
    const raw = this.approval()?.pluginSeverity?.trim().toLowerCase() ?? "";
    if (this.command() || WARNING.has(raw)) {
      return "warning";
    }
    return DANGER.has(raw) ? "danger" : "info";
  });

  private readonly agentId = computed(() => this.approval()?.request.agentId?.trim() || null);
  protected readonly plugin = computed(() =>
    this.approval()?.kind === "plugin" ? this.approval()?.pluginId?.trim() : undefined,
  );
  /** The agent, for a request that does not say it in its title. */
  protected readonly agent = computed(() => {
    const id = this.agentId();
    return id ? { id, name: this.agentLabel(id) } : null;
  });
  /** "<agent> wants to run a command", cut where the agent and the automation go. */
  protected readonly sentence = computed(() => {
    const agent = this.agent();
    if (!this.command() || !agent) {
      return null;
    }
    const parts = t(this.sentenceKey()).split("{agent}");
    return { agent, parts: parts.map((part) => part.split("{name}")) };
  });
  protected readonly automation = computed(
    () => this.approval()?.request.streamProposal?.name ?? "",
  );
  protected readonly sessionSuffix = computed(() => {
    const props = this.props();
    if (!props) {
      return "";
    }
    const { approval, currentSessionKey, sourceSession } = props;
    const key = this.modal()
      ? (approval.sourceSessionKey ?? approval.request.sessionKey)
      : this.command() && approval.sourceSessionKey;
    if (!key || (currentSessionKey && areUiSessionKeysEquivalent(key, currentSessionKey))) {
      return "";
    }
    const session = resolveSessionDisplayName(key, sourceSession);
    return ` ${t("execApproval.inSession", { session })}`;
  });
  protected readonly title = computed(() => {
    const approval = this.approval();
    return approval ? approvalTitle(approval) : "";
  });
  protected readonly fullTitle = computed(() => {
    const sentence = this.sentence();
    const title = sentence
      ? t(this.sentenceKey(), { agent: sentence.agent.name, name: this.automation() })
      : this.title();
    return title + this.sessionSuffix();
  });
  protected readonly requestedBy = computed(() => {
    const { approval, sourceSession } = this.props() ?? {};
    const key = approval?.sourceSessionKey;
    return key && !this.command() && !this.modal()
      ? resolveSessionDisplayName(key, sourceSession)
      : null;
  });
  protected readonly scope = computed(() => {
    const scope = this.approval()?.request.scope;
    return this.command() && scope && scope.kind !== "standing-grant"
      ? summarizeApprovalScopeLabel(scope)
      : null;
  });
  protected readonly reviewPath = computed(() => {
    const approval = this.approval();
    return approval ? approvalReviewPath(approval, this.context.basePath) : null;
  });
  protected readonly decisions = computed((): DecisionButton[] => {
    const props = this.props();
    if (!props) {
      return [];
    }
    const { approval, variant, connected } = props;
    const shortcuts = variant === "modal";
    return approvalCardDecisions(approval, variant).map((decision) => {
      const label = approvalDecisionLabel(decision, approval);
      return {
        decision,
        label,
        title:
          shortcuts && connected && this.canGrant()
            ? `${label} (${formatApprovalDecisionShortcut(decision)})`
            : label,
        kind: this.buttonKind(decision),
        review: needsReviewPage(approval, decision),
        shortcut: shortcuts && this.command() && decision === "allow-once",
      };
    });
  });

  constructor() {
    let approvalId: string | undefined;
    effect(() => {
      const props = this.props();
      const waits = props?.busy && props.connected && this.canGrant();
      if (props?.approval.id !== approvalId || !waits) {
        this.presentation.retire();
      }
      approvalId = props?.approval.id;
    });
    inject(DestroyRef).onDestroy(() => this.presentation.retire());
    restoreLostFocus(
      () => this.approval()?.id,
      () => {
        const heading = this.heading()?.nativeElement;
        if (heading) {
          focusProgrammatically(heading);
        }
      },
    );
  }

  /** What a click on a button does, for the shortcuts of the dialog. */
  async decide(approvalId: string, decision: ExecApprovalDecision): Promise<void> {
    const props = untracked(this.props);
    if (props?.approval.id !== approvalId || untracked(this.blocked)) {
      return;
    }
    if (needsReviewPage(props.approval, decision)) {
      this.window?.location.assign(approvalReviewPath(props.approval, this.context.basePath));
      return;
    }
    if (!untracked(this.canGrant)) {
      return;
    }
    this.pendingDecision.set(decision);
    await this.presentation.run(props.onDecision(approvalId, decision));
  }

  protected isPending(decision: ExecApprovalDecision): boolean {
    return this.deciding() && this.pendingDecision() === decision;
  }

  protected review(event: Event): void {
    if (this.blocked()) {
      event.preventDefault();
    }
  }

  private sentenceKey(): string {
    const proposal = this.approval()?.request.streamProposal;
    if (!proposal) {
      return "execApproval.agentRunCommand";
    }
    return proposal.operation === "add"
      ? "execApproval.agentStartWatcher"
      : "execApproval.agentChangeWatcher";
  }

  private buttonKind(decision: ExecApprovalDecision): DecisionButton["kind"] {
    switch (decision) {
      case "allow-once":
        return "primary";
      case "allow-always":
        return "tertiary";
      case "deny":
        return this.command() ? "ghost" : "danger";
    }
  }
}
