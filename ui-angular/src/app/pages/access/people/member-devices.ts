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
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { getLocale, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import {
  countDevices,
  deviceApprover,
  memberDeviceRemovalKeys,
  memberPresence,
} from "@ui/pages/access/people-format.ts";
import type { MemberDevice, OwnerDevice } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { Confirmation } from "./confirmation";
import { focusCarbon } from "./focus-carbon";
import { PeopleMotion } from "./people-motion";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

const NO_KEYS: ReadonlySet<string> = new Set();

/** One device, and which others lose access with it. */
@Component({
  selector: "li[appAccessDevice]",
  imports: [CdsButton, CdsTag, Confirmation, TranslatePipe],
  template: `
    <div class="ocid-access__device-info">
      <div class="ocid-access__title">{{ device().label }}</div>
      @if (toolDeviceKeys().has(device().peerKey)) {
        <cds-tag size="sm" type="gray">{{ "openclawId.runsTools" | t }}</cds-tag>
      }
      @for (fact of facts(); track $index) {
        <p class="ocid-access__hint">{{ fact }}</p>
      }
    </div>
    @if (removable()) {
      @if (confirming()) {
        <app-access-confirmation
          [action]="'Remove ' + device().label"
          [disabled]="disabled()"
          (cancelled)="confirm(false)"
          (confirmed)="remove.emit(device())"
        >
          <p>{{ consequence() }}</p>
          @for (tool of toolDevices(); track tool.peerKey) {
            <p>{{ "openclawId.revokeNode" | t: { device: tool.label } }}</p>
          }
          <p class="ocid-access__hint">
            Removed devices disconnect now, and their running tasks stop. Completed work and
            conversations stay here.
          </p>
        </app-access-confirmation>
      } @else {
        <cds-button
          #trigger
          size="sm"
          kind="tertiary"
          [disabled]="disabled()"
          (click)="confirm(true)"
          >Remove device</cds-button
        >
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "ocid-access__device",
    "[class.ocid-access__device--highlighted]": "highlighted()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessDevice {
  readonly device = input.required<MemberDevice>();
  readonly devices = input.required<readonly MemberDevice[]>();
  readonly ownerDevices = input.required<readonly OwnerDevice[]>();
  readonly toolDeviceKeys = input.required<ReadonlySet<string>>();
  readonly nowMs = input.required<number>();
  readonly reviewKey = input.required<string>();
  readonly highlighted = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly readOnly = input(false, { transform: flag });
  readonly remove = output<MemberDevice>();

  private readonly motion = inject(PeopleMotion);
  private readonly injector = inject(Injector);
  private readonly trigger = viewChild<ElementRef<HTMLElementTagNameMap["cds-button"]>>("trigger");

  /** Closed again when the list of access has changed. */
  protected readonly confirming = linkedSignal({
    source: this.reviewKey,
    computation: () => false,
  });
  protected readonly removable = computed(
    () => !this.readOnly() && !this.device().current && this.device().removable !== false,
  );
  private readonly removed = computed(() => memberDeviceRemovalKeys(this.devices(), this.device()));
  protected readonly toolDevices = computed(() =>
    this.devices().filter(
      ({ peerKey }) => this.toolDeviceKeys().has(peerKey) && this.removed().has(peerKey),
    ),
  );
  protected readonly consequence = computed(() => {
    const count = this.removed().size;
    return count === 1
      ? "1 device will be removed."
      : `${countDevices(count)} will be removed: this device and ${countDevices(count - 1)} it approved, directly or indirectly.`;
  });
  protected readonly facts = computed(() => {
    const device = this.device();
    const approver = () => deviceApprover(device, this.devices(), this.ownerDevices());
    const added = device.enrolledAtMs;
    return [
      device.current
        ? roleText("currentDevice")
        : added
          ? roleText("enrolled", { date: new Date(added).toLocaleString(getLocale()) })
          : approver(),
      added && (device.approval || device.approvedByPeerKey) ? approver() : null,
      !added || device.lastSeenAt || device.connections
        ? memberPresence([device], this.nowMs())
        : null,
    ].filter((fact) => fact !== null);
  });

  protected confirm(open: boolean): void {
    this.motion.update(() => this.confirming.set(open));
    if (!open) {
      afterNextRender(() => focusCarbon(this.trigger()), { injector: this.injector });
    }
  }
}

/** The devices of one person. A link can name one of them, which then comes first. */
@Component({
  selector: "app-access-devices",
  imports: [AccessDevice],
  template: `
    @if (missing()) {
      <p class="ocid-access__device-missing ocid-access__hint" role="status">
        This browser is not on this member’s device list.
      </p>
    }
    @if (rows().length) {
      <ul class="ocid-access__devices" [attr.aria-label]="label()">
        @for (device of rows(); track device.peerKey) {
          <li
            appAccessDevice
            [device]="device"
            [devices]="devices()"
            [ownerDevices]="ownerDevices()"
            [toolDeviceKeys]="toolDeviceKeys()"
            [nowMs]="nowMs()"
            [reviewKey]="reviewKey()"
            [highlighted]="device.peerKey === selectedDevice()"
            [disabled]="disabled()"
            [readOnly]="readOnly()"
            (remove)="remove.emit($event)"
          ></li>
        }
      </ul>
    }
  `,
  styleUrls: ["../styles/rows.css", "../styles/devices.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessDevices {
  readonly devices = input.required<readonly MemberDevice[]>();
  readonly label = input.required<string>();
  readonly ownerDevices = input<readonly OwnerDevice[]>([]);
  /** Devices that also run tools for this claw. */
  readonly toolDeviceKeys = input(NO_KEYS);
  readonly nowMs = input.required<number>();
  /** An open question closes when this changes. */
  readonly reviewKey = input("");
  readonly selectedDevice = input<string>();
  readonly disabled = input(false, { transform: flag });
  readonly readOnly = input(false, { transform: flag });
  readonly remove = output<MemberDevice>();

  protected readonly missing = computed(() => {
    const selected = this.selectedDevice();
    return Boolean(selected) && !this.devices().some((device) => device.peerKey === selected);
  });
  protected readonly rows = computed(() => {
    const selected = this.selectedDevice();
    return selected
      ? this.devices().toSorted(
          (a, b) => Number(b.peerKey === selected) - Number(a.peerKey === selected),
        )
      : this.devices();
  });
}
