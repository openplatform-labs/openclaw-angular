import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import qrcode from "qrcode";

/** The white border that a scanner needs, in modules. */
const QUIET_ZONE = 4;

/**
 * `value` as a QR code, black on white in every theme:
 *
 *     <app-qr-code size="116px" [value]="url()" [label]="'openclawId.resetQr' | t" />
 *
 * `size` is a CSS width. The file brings the encoder with it: import it on demand, or from a part
 * that is loaded on demand.
 *
 * Port of ui/src/components/solid/qr-code.tsx.
 */
@Component({
  selector: "app-qr-code",
  template: `
    <svg
      class="qr-code"
      role="img"
      shape-rendering="crispEdges"
      [attr.aria-label]="label()"
      [attr.viewBox]="'0 0 ' + symbol().extent + ' ' + symbol().extent"
      [style.width]="size()"
    >
      <path fill="#000" [attr.d]="symbol().path" />
    </svg>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    svg {
      display: block;
      flex: none;
      box-sizing: border-box;
      aspect-ratio: 1;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: #fff;
      /* Forced colours would make the background as dark as the code. */
      forced-color-adjust: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrCode {
  readonly value = input.required<string>();
  /** What the code leads to, for assistive technology. */
  readonly label = input.required<string>();
  readonly size = input.required<string>();

  protected readonly symbol = computed(() => {
    const { size, data } = qrcode.create(this.value(), { errorCorrectionLevel: "M" }).modules;
    let path = "";
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!data[y * size + x]) {
          continue;
        }
        let run = 1;
        while (x + run < size && data[y * size + x + run]) {
          run += 1;
        }
        path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
        x += run - 1;
      }
    }
    return { extent: size + QUIET_ZONE * 2, path };
  });
}
