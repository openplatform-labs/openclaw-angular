import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { CreatedNodeInvite } from "@ui/pages/access/nodes.ts";
import type { Link, NodeInvite, NodeRecord } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { NodeDialog } from "./node-dialog";
import { NodeRow } from "./node-row";

export type CreateNode = (label: string) => Promise<CreatedNodeInvite | undefined>;
export type DecideNode = (invite: NodeInvite, approve: boolean) => Promise<boolean | undefined>;

/** The computers that run tools for this claw through OpenClaw ID, and the invitations for more. */
@Component({
  selector: "app-access-nodes",
  imports: [CdsButton, NodeDialog, NodeRow, TranslatePipe],
  templateUrl: "./node-section.html",
  styleUrls: ["../styles/rows.css", "../styles/nodes.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeSection {
  readonly link = input.required<Link>();
  /** The one request that a link asks to review. */
  readonly onlyInvite = input<NodeInvite>();
  /** The Gateway has a relay that nodes can reach. */
  readonly canCreate = input(false, { transform: flag });
  readonly canRevoke = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly error = input<string>();
  readonly reviewKey = input("");
  readonly create = input.required<CreateNode>();
  readonly decide = input.required<DecideNode>();
  readonly revoke = output<NodeInvite>();
  readonly remove = output<NodeRecord>();

  private readonly selected = signal<string | undefined>(undefined);
  private readonly createdId = signal<string | undefined>(undefined);
  protected readonly selectedInvite = computed(() =>
    this.link().nodeInvites?.find((invite) => invite.inviteId === this.selected()),
  );
  /** A new invitation, and whether the Gateway has listed it since. */
  private readonly created = linkedSignal<
    { inviteId: string | undefined; listed: boolean },
    { inviteId: string; listed: boolean } | undefined
  >({
    source: () => {
      const inviteId = this.createdId();
      const listed = this.link().nodeInvites?.some((invite) => invite.inviteId === inviteId);
      return { inviteId, listed: listed ?? false };
    },
    computation: ({ inviteId, listed }, previous) =>
      inviteId === undefined
        ? undefined
        : {
            inviteId,
            listed: listed || (previous?.value?.inviteId === inviteId && previous.value.listed),
          },
  });
  protected readonly open = computed(() => {
    const id = this.selected();
    const created = this.created();
    return (
      id === "new" ||
      this.selectedInvite() !== undefined ||
      (created !== undefined && created.inviteId === id && !created.listed)
    );
  });
  protected readonly invites = computed(() => {
    const only = this.onlyInvite();
    return only
      ? [only]
      : (this.link().nodeInvites ?? []).filter(
          ({ status }) => status === "pending" || status === "open",
        );
  });

  protected select(id: string): void {
    this.selected.set(id);
  }

  protected readonly close = (): void => this.selected.set(undefined);

  protected readonly showCreated = (invite: CreatedNodeInvite): void => {
    this.createdId.set(invite.inviteId);
    this.selected.set(invite.inviteId);
  };
}
