import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { CreatedNodeInvite } from "@ui/pages/access/nodes.ts";
import type { NodeInvite } from "@ui/pages/access/types.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { createInterval } from "../../../core/adapters/timers";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { NodeInviteLink } from "./node-invite-link";
import { NodeReview } from "./node-review";

const LABEL_LENGTH = 128;
const now = () => Math.floor(Date.now() / 1000);

/** Adds a node: a label, then its private link, then the code to compare and what it may do. */
@Component({
  selector: "app-access-node-dialog",
  imports: [
    CdsButton,
    CdsTextInput,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    NodeInviteLink,
    NodeReview,
  ],
  templateUrl: "./node-dialog.html",
  styleUrl: "../styles/dialogs.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeDialog {
  readonly invite = input<NodeInvite>();
  readonly error = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly canCreate = input(false, { transform: flag });
  readonly create = input.required<(label: string) => Promise<CreatedNodeInvite | undefined>>();
  readonly decide =
    input.required<(invite: NodeInvite, approve: boolean) => Promise<boolean | undefined>>();
  readonly created = input<(invite: CreatedNodeInvite) => void>();
  readonly closed = output();

  protected readonly label = signal("");
  /** The link is only here. It is gone with the dialog and with a decision. */
  protected readonly link = signal<CreatedNodeInvite | undefined>(undefined);
  private readonly outcome = signal<"approved" | "denied" | undefined>(undefined);
  private readonly now = signal(now());
  private alive = true;

  protected readonly state = computed(() => {
    const outcome = this.outcome();
    if (outcome) return outcome;
    const invite = this.invite();
    if (invite) {
      const waiting = invite.status === "open" || invite.status === "pending";
      return waiting && (invite.pending?.decideBy ?? invite.expiresAt) <= this.now()
        ? "expired"
        : invite.status;
    }
    const link = this.link();
    return link ? (link.expiresAt <= this.now() ? "expired" : "open") : "create";
  });
  protected readonly pending = computed(() =>
    this.state() === "pending" ? this.invite()?.pending : undefined,
  );
  protected readonly countdown = computed(() => {
    const expiresAt = this.link()?.expiresAt ?? this.invite()?.expiresAt ?? this.now();
    const seconds = Math.max(0, Math.floor(expiresAt - this.now()));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  });
  protected readonly creatable = computed(
    () => !this.disabled() && this.canCreate() && this.label().trim() !== "",
  );

  constructor() {
    createInterval(
      () => this.now.set(now()),
      () => 1000,
    );
    inject(DestroyRef).onDestroy(() => (this.alive = false));
  }

  protected edit(field: { value: string }, value: string): void {
    const label = value.slice(0, LABEL_LENGTH);
    if (label !== value) field.value = label;
    this.label.set(label);
  }

  protected keydown(event: KeyboardEvent): void {
    if (event.key === "Enter" && !isComposingKeyboardEvent(event)) {
      event.preventDefault();
      void this.submit();
    }
  }

  protected async submit(): Promise<void> {
    if (!this.creatable()) return;
    const created = await this.create()(this.label().trim());
    if (this.alive && created) {
      this.link.set(created);
      this.created()?.(created);
    }
  }

  protected async answer(approve: boolean): Promise<void> {
    const invite = this.invite();
    if (!invite || !(await this.decide()(invite, approve)) || !this.alive) return;
    this.outcome.set(approve ? "approved" : "denied");
    this.link.set(undefined);
  }
}
