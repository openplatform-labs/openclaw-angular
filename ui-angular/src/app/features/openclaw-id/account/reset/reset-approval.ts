import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import type { ResetStatus } from "@openclaw-src/shared/openclaw-id-reset.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { QrCode } from "../../../../shared/ui/qr-code";
import { OpenClawIdCode } from "../dialogs/verification-code";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

/** How the owner approves a reset on another device: a code, and the address as text and QR code. */
@Component({
  selector: "app-reset-approval",
  imports: [CdsButton, OpenClawIdCode, QrCode, TranslatePipe],
  template: `
    @let approval = status();
    <p>{{ "openclawId.resetInstructions" | t }}</p>
    @if (approval.code; as code) {
      <app-openclaw-id-code [code]="code" />
    }
    @if (expires(); as time) {
      <span class="muted">{{ "openclawId.resetExpires" | t: { time } }}</span>
    }
    @if (approval.approveUrl; as url) {
      <div class="address">
        <app-qr-code size="116px" [value]="url" [label]="'openclawId.resetQr' | t" />
        <div>
          <span class="url">{{ url }}</span>
          <div class="copy">
            <cds-button size="sm" kind="tertiary" (click)="copy(url)">{{
              "openclawId.resetCopyUrl" | t
            }}</cds-button>
            @if (approval.code; as code) {
              <cds-button size="sm" kind="tertiary" (click)="copy(code)">{{
                "common.copyCode" | t
              }}</cds-button>
            }
          </div>
          <span class="muted notice" role="status">{{ notice() }}</span>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      min-width: 0;
    }

    p {
      margin: 0;
    }

    .muted {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .address {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      align-items: center;

      > div {
        flex: 1 1 180px;
        min-width: 0;
      }
    }

    .url {
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      overflow-wrap: anywhere;
      user-select: text;
    }

    .copy {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-block-start: 8px;
    }

    .notice {
      display: block;
      min-height: 1lh;
      margin-block-start: 4px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetApprovalView {
  readonly status = input.required<ResetStatus>();

  protected readonly notice = signal("");
  protected readonly expires = computed(() => {
    const { expiresAtMs } = this.status();
    return expiresAtMs ? new Date(expiresAtMs).toLocaleTimeString() : "";
  });

  protected async copy(value: string): Promise<void> {
    this.notice.set(t((await copyToClipboard(value)) ? "common.copied" : "common.copyFailed"));
  }
}
