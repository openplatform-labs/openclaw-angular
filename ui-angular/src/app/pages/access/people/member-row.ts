import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { PeopleOperationError } from "@ui/pages/access/people-error.ts";
import {
  countDevices,
  memberName,
  memberPresence,
  memberRunning,
  roleName,
} from "@ui/pages/access/people-format.ts";
import type { Member, MemberDevice, OwnerDevice } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { AccessAvatar } from "./access-avatar";
import { Confirmation } from "./confirmation";
import { focusCarbon } from "./focus-carbon";
import { AccessDevices } from "./member-devices";
import { OperationErrorView } from "./operation-error";
import { MotionEnterDirective, MotionGroupDirective, PeopleMotion } from "./people-motion";

/** One member: role, devices and removal. Projected content stands below the name. */
@Component({
  selector: "li[appAccessMember]",
  imports: [
    AccessAvatar,
    AccessDevices,
    CdsButton,
    CdsTag,
    Confirmation,
    OperationErrorView,
    TranslatePipe,
  ],
  hostDirectives: [MotionGroupDirective, MotionEnterDirective],
  template: `
    <app-access-avatar [name]="name()" />
    <div class="ocid-access__person">
      <div class="ocid-access__title">{{ name() }}</div>
      <div class="ocid-access__hint" [attr.title]="details()">{{ details() }}</div>
    </div>
    <div class="ocid-access__actions ocid-access__member-actions">
      @if (removable() && !confirming()) {
        <cds-button
          #trigger
          class="ocid-access__remove"
          size="sm"
          kind="tertiary"
          [disabled]="disabled()"
          (click)="confirm(true)"
          >Remove</cds-button
        >
      }
      @if (member().recoveryKit) {
        <cds-tag class="ocid-access__kit-badge" size="sm" type="gray">Recovery kit saved</cds-tag>
      }
      <span class="ocid-access__role">{{ roleLabel() }}</span>
    </div>
    <ng-content />
    @if (member().roleDefined === false) {
      <p class="ocid-access__role-notice" role="status">
        <strong>{{ "accessPage.blocked" | t }}: </strong>
        {{ "accessPage.undefinedRole" | t: { role: member().role } }}
      </p>
    }
    @if (removable() && confirming()) {
      <app-access-confirmation
        [action]="'Remove ' + name()"
        [disabled]="disabled()"
        (cancelled)="confirm(false)"
        (confirmed)="remove.emit(member())"
      >
        <p>Their devices disconnect now, and their running tasks stop.</p>
        <p class="ocid-access__hint">
          Completed work and conversations stay here. They need a new invite to return.
        </p>
      </app-access-confirmation>
    }
    <app-access-devices
      [devices]="member().devices ?? []"
      [label]="'accessPage.memberDevicesLabel' | t: { name: name() }"
      [ownerDevices]="ownerDevices()"
      [nowMs]="nowMs()"
      [reviewKey]="reviewKey()"
      [selectedDevice]="selectedDevice()"
      [disabled]="disabled()"
      [readOnly]="readOnly()"
      (remove)="removeDevice.emit($event)"
    />
    <div class="ocid-access__row-error"><app-access-error [error]="ownError()" /></div>
  `,
  styleUrls: ["../styles/rows.css", "../styles/member-row.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "ocid-access__row ocid-access__row--member",
    "[class.ocid-access__row--confirming]": "confirming()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemberRow {
  readonly member = input.required<Member>();
  readonly ownerDevices = input<readonly OwnerDevice[]>([]);
  readonly nowMs = input.required<number>();
  readonly sessionTitle = input.required<(sessionKey: string) => string | undefined>();
  /** An open question closes when this changes. */
  readonly reviewKey = input("");
  readonly selectedDevice = input<string>();
  readonly error = input<PeopleOperationError | null>(null);
  /** The person who looks at the page. */
  readonly self = input(false, { transform: flag });
  readonly readOnly = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly remove = output<Member>();
  readonly removeDevice = output<MemberDevice>();

  private readonly motion = inject(PeopleMotion);
  private readonly injector = inject(Injector);
  private readonly trigger = viewChild<ElementRef<HTMLElementTagNameMap["cds-button"]>>("trigger");

  protected readonly confirming = linkedSignal({
    source: this.reviewKey,
    computation: () => false,
  });
  protected readonly removable = computed(() => !this.readOnly() && !this.self());
  protected readonly name = computed(() => memberName(this.member()));
  protected readonly roleLabel = computed(() => roleName(this.member().role));
  protected readonly ownError = computed(() => {
    const error = this.error();
    return error?.target === `member:${this.member().accountId}` ? error : null;
  });
  protected readonly details = computed(() => {
    const { email, peerKeys, devices = [] } = this.member();
    const unseen =
      devices.length > 0 &&
      devices.every((device) => device.enrolledAtMs && !device.connections && !device.lastSeenAt);
    return [
      email !== this.name() ? email : undefined,
      countDevices(peerKeys.length),
      unseen ? undefined : memberPresence(devices, this.nowMs()),
      memberRunning(devices, this.sessionTitle()),
    ]
      .filter(Boolean)
      .join(" · ");
  });

  protected confirm(open: boolean): void {
    this.motion.update(() => this.confirming.set(open));
    if (!open) {
      afterNextRender(() => focusCarbon(this.trigger()), { injector: this.injector });
    }
  }
}
