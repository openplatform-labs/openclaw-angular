import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import {
  canDecideApproval,
  type ExecApprovalDecision,
  type ExecApprovalRequest,
} from "@ui/app/exec-approval.ts";
import { activeElement } from "@ui/components/focus-navigation.ts";
import { composerInputFocusElement } from "@ui/lib/composer-input.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import type { ChatPaneElement } from "@ui/pages/chat/chat-pane-elements.ts";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { ModalDialogElement } from "../../shared/dialogs/modal-dialog.element";
import { approvalRemainingLabel, createApprovalTime } from "./approval-countdown";
import { approvalTitle, resolveApprovalDecisions } from "./approval-decisions";
import { ApprovalQueueList } from "./approval-queue-list";
import {
  type ApprovalDecisionHandler,
  ExecApprovalCard,
  type ExecApprovalCardProps,
} from "./exec-approval-card";
import {
  EXEC_APPROVAL_TAG,
  ExecApprovalElement,
  type ExecApprovalFocusOrigin,
} from "./exec-approval.element";

export type ExecApprovalProps = {
  readonly queue: readonly ExecApprovalRequest[];
  readonly busy: boolean;
  readonly connected: boolean;
  readonly canGrant: boolean;
  readonly errors: ReadonlyMap<string, string>;
  readonly nodeNames?: ReadonlyMap<string, string>;
  readonly sessions?: readonly GatewaySessionRow[];
  /** Looks up the session of a request that is not in `sessions`. */
  readonly describeSourceSession?: (key: string) => Promise<GatewaySessionRow | null | undefined>;
  readonly currentSessionKey?: string;
  readonly onDecision: ApprovalDecisionHandler;
};

const TEXT_ENTRY = "input, textarea, [contenteditable]:not([contenteditable='false'])";

/** Only with Ctrl or Cmd: a bare key, Enter too, never decides. */
function shortcutDecision(event: KeyboardEvent): ExecApprovalDecision | null {
  const typing = event
    .composedPath()
    .some((target) => target instanceof Element && target.closest(TEXT_ENTRY) !== null);
  if (typing) {
    return null;
  }
  if (matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.approveAlways, event)) {
    return "allow-always";
  }
  if (matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.modifiedEnter, event)) {
    return "allow-once";
  }
  return matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.denyApproval, event) ? "deny" : null;
}

/**
 * The dialog with the requests that wait, one at a time. It opens with `show()` on its element and
 * shows the same request until that is decided, also when another one arrives.
 */
@Component({
  selector: "openclaw-exec-approval",
  imports: [ApprovalQueueList, ExecApprovalCard, ModalDialog],
  template: `
    @if (card(); as card) {
      <openclaw-modal-dialog
        #dialog
        [label]="title()"
        [description]="description()"
        (keydown)="handleKey($event)"
        (modalCancel)="cancel($event)"
      >
        <div class="exec-approval-modal-stack">
          <openclaw-exec-approval-card [props]="card" />
        </div>
      </openclaw-modal-dialog>
    }
    <ng-template #pendingQueue>
      <app-approval-queue-list
        [queue]="queue()"
        [activeId]="active()?.id"
        (approvalSelect)="selected.set($event)"
      />
    </ng-template>
  `,
  styleUrl: "./styles/exec-approval-modal.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExecApproval {
  readonly props = input<ExecApprovalProps>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly cardView = viewChild(ExecApprovalCard);
  private readonly dialog = viewChild("dialog", { read: ElementRef<HTMLElement> });
  private readonly pendingQueue = viewChild.required("pendingQueue", { read: TemplateRef });

  protected readonly queue = computed(() => this.props()?.queue ?? []);
  protected readonly selected = linkedSignal<readonly ExecApprovalRequest[], string | null>({
    source: this.queue,
    computation: (queue, previous) =>
      queue.some((approval) => approval.id === previous?.value)
        ? (previous?.value ?? null)
        : (queue[0]?.id ?? null),
  });
  /** Set while the dialog is open. An empty queue closes it. */
  private readonly origin = linkedSignal<boolean, ExecApprovalFocusOrigin | null>({
    source: () => this.queue().length > 0,
    computation: (waiting, previous) => (waiting ? (previous?.value ?? null) : null),
  });
  protected readonly active = computed(
    () => this.queue().find((approval) => approval.id === this.selected()) ?? this.queue()[0],
  );
  private readonly sourceKey = computed(() => {
    const approval = this.active();
    return approval?.sourceSessionKey ?? approval?.request.sessionKey ?? null;
  });
  private readonly listedSource = computed(() => {
    const key = this.sourceKey();
    return key
      ? this.props()?.sessions?.find((row) => areUiSessionKeysEquivalent(row.key, key))
      : undefined;
  });
  /** The session that has to be looked up, to say its name. */
  private readonly unknownSource = computed(() => {
    const { connected, currentSessionKey: current } = this.props() ?? {};
    const key = this.sourceKey();
    return this.origin() &&
      connected &&
      key &&
      !this.listedSource() &&
      !(current && areUiSessionKeysEquivalent(key, current))
      ? key
      : null;
  });
  private readonly describedSource = signal<{ key: string; row: GatewaySessionRow } | null>(null);

  protected readonly title = computed(() => {
    const approval = this.active();
    return approval ? approvalTitle(approval) : "";
  });
  private readonly now = createApprovalTime(() =>
    this.origin() ? this.active()?.expiresAtMs : undefined,
  );
  protected readonly description = computed(() => {
    const expiresAtMs = this.active()?.expiresAtMs;
    return expiresAtMs === undefined ? "" : approvalRemainingLabel(expiresAtMs, this.now());
  });
  protected readonly card = computed((): ExecApprovalCardProps | null => {
    const props = this.props();
    const approval = this.active();
    if (!this.origin() || !props || !approval) {
      return null;
    }
    const described = this.describedSource();
    return {
      approval,
      sourceSession:
        this.listedSource() ?? (described?.key === this.sourceKey() ? described?.row : undefined),
      currentSessionKey: props.currentSessionKey,
      nodeDisplayName: props.nodeNames?.get(approval.request.nodeId ?? ""),
      busy: props.busy,
      connected: props.connected,
      canGrant: props.canGrant,
      error: props.errors.get(approval.id) ?? null,
      variant: "modal",
      queueCount: props.queue.length,
      pendingQueue: this.pendingQueue(),
      onDecision: props.onDecision,
    };
  });

  constructor() {
    const { element } = this;
    if (!(element instanceof ExecApprovalElement)) {
      throw new Error(`The approvals dialog needs the element "${EXEC_APPROVAL_TAG}".`);
    }
    element.controller = {
      isOpen: () => untracked(this.origin) !== null,
      show: (origin) => untracked(() => this.show(origin)),
    };
    inject(DestroyRef).onDestroy(() => {
      element.controller = undefined;
    });

    effect((onCleanup) => {
      const key = this.unknownSource();
      const describe = untracked(this.props)?.describeSourceSession;
      if (!key || !describe) {
        return;
      }
      let current = true;
      onCleanup(() => {
        current = false;
      });
      void this.describe(key, describe).then((row) => {
        if (current && row) {
          this.describedSource.set({ key, row });
        }
      });
    });

    // The last request is gone, and often the button that opened the dialog too.
    let last: ExecApprovalFocusOrigin | null = null;
    afterRenderEffect(() => {
      const origin = this.origin();
      const closed = last;
      last = origin;
      if (closed && !origin && activeElement(element) === element.ownerDocument.body) {
        const target = this.returnTarget(closed);
        if (target) {
          focusProgrammatically(target);
        }
      }
    });
  }

  protected handleKey(event: KeyboardEvent): void {
    const props = this.props();
    const approval = this.active();
    const card = this.cardView();
    if (
      !props?.connected ||
      !approval ||
      !card ||
      event.defaultPrevented ||
      event.repeat ||
      props.busy ||
      card.deciding() ||
      !canDecideApproval(approval, props.canGrant)
    ) {
      return;
    }
    const decision = shortcutDecision(event);
    if (decision && resolveApprovalDecisions(approval).includes(decision)) {
      event.preventDefault();
      void card.decide(approval.id, decision);
    }
  }

  protected cancel(event: Event): void {
    if (event.defaultPrevented) {
      return;
    }
    if (this.props()?.busy || this.cardView()?.deciding()) {
      event.preventDefault();
      return;
    }
    const dialog: unknown = this.dialog()?.nativeElement;
    const target = this.returnTarget(this.origin());
    if (dialog instanceof ModalDialogElement && target) {
      dialog.setReturnFocusTarget(target);
    }
    this.origin.set(null);
  }

  private show(origin?: ExecApprovalFocusOrigin): void {
    if (this.queue().length === 0 || this.origin()) {
      return;
    }
    const opener = origin ? origin.opener : activeElement(this.element);
    this.origin.set(
      origin ?? { opener, pane: opener?.closest<ChatPaneElement>("openclaw-chat-pane") ?? null },
    );
  }

  private returnTarget(origin: ExecApprovalFocusOrigin | null): HTMLElement | null {
    if (origin?.opener?.isConnected) {
      return origin.opener;
    }
    const composer = origin?.pane?.isConnected ? origin.pane.composerElement : null;
    const target = composer ? composerInputFocusElement(composer) : null;
    return target?.isConnected ? target : null;
  }

  private async describe(
    key: string,
    describe: NonNullable<ExecApprovalProps["describeSourceSession"]>,
  ): Promise<GatewaySessionRow | null | undefined> {
    try {
      return await describe(key);
    } catch {
      // The card shows the key of the session instead of its name.
      return null;
    }
  }
}
