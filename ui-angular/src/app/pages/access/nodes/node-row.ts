import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import type { NodeRecord, OwnerDevice } from "@ui/pages/access/types.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { Confirmation } from "../people/confirmation";
import { focusCarbon } from "../people/focus-carbon";

/** A computer that runs tools for this claw. It may also be a device of the owner. */
@Component({
  selector: "li[appAccessNode]",
  imports: [CdsButton, Confirmation],
  template: `
    <div class="ocid-access__node-info">
      <div class="ocid-access__title">{{ title() }}</div>
      <p class="ocid-access__hint ocid-access__node-details" [attr.title]="details()">
        {{ details() }}
      </p>
    </div>
    @if (confirming()) {
      <app-access-confirmation
        [action]="
          ownDevice() ? 'Stop using ' + ownDevice()!.label + ' for tools' : 'Remove ' + node().label
        "
        [disabled]="disabled()"
        (cancelled)="confirm(false)"
        (confirmed)="remove.emit(node())"
      >
        <p>{{ consequence() }}</p>
      </app-access-confirmation>
    } @else {
      <cds-button
        #trigger
        size="sm"
        kind="tertiary"
        [class.ocid-access__node-remove]="!ownDevice()"
        [disabled]="disabled()"
        (click)="confirm(true)"
        >{{ ownDevice() ? "Stop using for tools" : "Remove node" }}</cds-button
      >
    }
  `,
  styleUrl: "../styles/nodes.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__row ocid-access__row--node" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NodeRow {
  readonly node = input.required<NodeRecord>();
  readonly ownerDevices = input<readonly OwnerDevice[]>([]);
  /** An open question closes when this changes. */
  readonly reviewKey = input("");
  readonly disabled = input(false, { transform: flag });
  readonly remove = output<NodeRecord>();

  private readonly injector = inject(Injector);
  private readonly trigger = viewChild<ElementRef<HTMLElementTagNameMap["cds-button"]>>("trigger");
  private readonly question = signal<string | null>(null);

  protected readonly confirming = computed(() => this.question() === this.reviewKey());
  protected readonly ownDevice = computed(() => this.deviceOf(this.node().ownerDevice));
  protected readonly title = computed(() => {
    const own = this.ownDevice();
    return own ? `${own.label} · Your device` : this.node().label;
  });
  protected readonly details = computed(() => {
    const { parentPeerKey, label, description, lastSeen, addedBy } = this.node();
    return [
      parentPeerKey && roleText("linkedNode"),
      label !== description.display_name && description.display_name,
      description.platform,
      lastSeen && `Last seen ${new Date(lastSeen * 1000).toLocaleString(getLocale())}`,
      addedBy &&
        !this.ownDevice() &&
        `Added by ${addedBy === "root" ? "recovery kit" : (this.deviceOf(addedBy)?.label ?? "removed owner device")}`,
    ]
      .filter(Boolean)
      .join(" · ");
  });
  protected readonly consequence = computed(() => {
    const own = this.ownDevice();
    if (own) {
      return `${own.label} stops running tools for this claw. You stay signed in on it, and it can still open this claw. To remove the Mac completely, use Signed-in devices in the account menu.`;
    }
    return this.node().parentPeerKey
      ? roleText("linkedNodeRemoval")
      : "Removing this node disconnects it and deletes its node pairing. It needs a new invitation to return.";
  });

  protected confirm(open: boolean): void {
    this.question.set(open ? this.reviewKey() : null);
    if (!open) {
      afterNextRender(() => focusCarbon(this.trigger()), { injector: this.injector });
    }
  }

  private deviceOf(fingerprint: string | undefined): OwnerDevice | undefined {
    return fingerprint
      ? this.ownerDevices().find((device) => device.deviceFp === fingerprint)
      : undefined;
  }
}
