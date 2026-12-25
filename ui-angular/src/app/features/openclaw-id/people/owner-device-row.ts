import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { MotionSection } from "./owner-dialog-motion";
import { OwnerDevicesState, type OwnerDeviceEntry } from "./owner-devices.state";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

type CarbonButton = ElementRef<HTMLElementTagNameMap["cds-button"]>;

/** One device of the owner. Removing its access is confirmed in the row itself. */
@Component({
  selector: "app-owner-device-row",
  imports: [CdsButton, CdsTag, ModalActions, TranslatePipe],
  template: `
    @let device = entry().device;
    <div class="text openclaw-id-devices__text">
      <strong class="openclaw-id-devices__label" [title]="device.label">{{ device.label }}</strong>
      <span class="hint">{{ place() }} · {{ approver() }}</span>
    </div>
    @if (device.nodePeerKey || entry().isThisBrowser) {
      <div class="tags">
        @if (device.nodePeerKey) {
          <cds-tag size="sm" type="gray">{{ "openclawId.runsTools" | t }}</cds-tag>
        }
        @if (entry().isThisBrowser) {
          <cds-tag size="sm" type="gray">{{ "openclawId.thisBrowser" | t }}</cds-tag>
        }
      </div>
    }
    @if (state.canRevoke() && !entry().isThisBrowser) {
      @if (confirming()) {
        <div class="confirmation">
          <div role="note">
            @for (sentence of explanation(); track $index) {
              <p>{{ sentence }}</p>
            }
          </div>
          <openclaw-modal-actions>
            <cds-button
              #cancel
              kind="secondary"
              size="sm"
              [disabled]="state.busy()"
              (click)="state.confirm(null)"
              >{{ "common.cancel" | t }}</cds-button
            >
            <cds-button
              kind="danger"
              size="sm"
              [disabled]="state.busy()"
              (click)="state.revoke(device)"
              >{{ "openclawId.revokeConfirm" | t: { device: device.label } }}</cds-button
            >
          </openclaw-modal-actions>
        </div>
      } @else {
        <cds-button
          #remove
          class="remove"
          kind="ghost"
          size="sm"
          [disabled]="state.busy()"
          (click)="state.confirm(device.devicePub)"
          >{{ "openclawId.revoke" | t }}</cds-button
        >
      }
    }
  `,
  // The rows of ui/src/components/openclaw-id/owner-devices-dialog.css.
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 0 12px;
      align-items: center;
      min-height: 56px;
      padding: 8px 6px 8px 12px;
      border-radius: 11px;
      transition: background 180ms;

      &:hover {
        background: color-mix(in srgb, var(--text) 4%, transparent);
      }

      &.confirming {
        background: color-mix(in srgb, var(--text) 5.5%, transparent);
      }

      &[data-gone] {
        min-height: 0;
        padding-block: 0;
        overflow: hidden;
        opacity: 0;
        transition:
          opacity 0.2s,
          height 0.26s cubic-bezier(0.2, 0.8, 0.2, 1),
          padding 0.26s;
      }
    }

    .text {
      display: grid;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    strong {
      color: var(--text-strong);
      font-weight: 500;
    }

    .hint {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      justify-content: flex-end;
      margin-inline-end: 6px;
    }

    .remove {
      grid-column: 3;
    }

    .confirmation {
      grid-column: 1 / -1;
      margin-block-start: 8px;
      padding-inline-end: 6px;
      overflow-wrap: anywhere;
      font-size: var(--control-ui-text-sm);
    }

    /* In the row, not at the end of the dialog, where they would stay in view. */
    .confirmation openclaw-modal-actions {
      position: static;
      padding-block: 10px 6px;
      background: none;
    }

    p {
      margin: 0;

      & + p {
        margin-block-start: 2px;
        color: var(--muted);
      }
    }

    @media (hover: hover) {
      .remove {
        opacity: 0;
      }

      :host(:hover) .remove,
      :host(:focus-within) .remove {
        opacity: 1;
      }
    }

    @media (max-width: 480px) {
      :host {
        grid-template-columns: minmax(0, 1fr) auto;
      }

      .tags {
        justify-content: flex-start;
        grid-row: 2;
        grid-column: 1;
      }

      .remove {
        grid-column: 2;
        grid-row: 1;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      :host,
      :host([data-gone]) {
        transition: none;
      }
    }
  `,
  hostDirectives: [MotionSection],
  host: { role: "listitem", "[class.confirming]": "confirming()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerDeviceRow {
  readonly entry = input.required<OwnerDeviceEntry>();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly state = inject(OwnerDevicesState);
  protected readonly confirming = computed(
    () => this.state.confirming() === this.entry().device.devicePub,
  );
  protected readonly place = computed(() =>
    t(
      this.entry().device.peerKeys.length > 0
        ? "openclawId.deviceRemote"
        : "openclawId.deviceLocal",
    ),
  );
  protected readonly approver = computed(() => {
    const { approver } = this.entry();
    switch (approver.kind) {
      case "kit":
        return t("openclawId.approvedByKit");
      case "device":
        return t("openclawId.approvedByDevice", { device: approver.label });
      case "removed":
        return t("openclawId.approvedByRemoved");
    }
  });
  /** What the removal does, with the way back as a sentence of its own at the end. */
  protected readonly explanation = computed(() => {
    const { label, nodePeerKey } = this.entry().device;
    const others = this.state.alsoRevoked();
    const message =
      others.length > 0
        ? t("openclawId.revokeCascade", {
            device: label,
            devices: others.map((other) => other.label).join(", "),
          })
        : t("openclawId.revokeOne", { device: label });
    const sentences = [
      ...new Intl.Segmenter(getLocale(), { granularity: "sentence" }).segment(message),
    ];
    const recoveryStart = sentences.at(-1)?.index ?? 0;
    const node = nodePeerKey ? [t("openclawId.revokeNode", { device: label })] : [];
    return recoveryStart > 0
      ? [message.slice(0, recoveryStart), ...node, message.slice(recoveryStart)]
      : [message, ...node];
  });
  private readonly cancel = viewChild<string, CarbonButton>("cancel", { read: ElementRef });
  private readonly remove = viewChild<string, CarbonButton>("remove", { read: ElementRef });

  constructor() {
    // The question takes the place of the button that led to it, and the other way round.
    let asked = false;
    afterRenderEffect(() => {
      const confirming = this.confirming();
      if (confirming === asked) {
        return;
      }
      asked = confirming;
      const { activeElement, body } = this.element.ownerDocument;
      if (!activeElement || activeElement === body || !activeElement.isConnected) {
        const target = (confirming ? this.cancel() : this.remove())?.nativeElement;
        void target?.updateComplete.then(() => target.isConnected && target.focus());
      }
    });
  }
}
