import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  resource,
  signal,
  viewChild,
} from "@angular/core";
import { createPublicShareQr } from "@ui/lib/public-share-qr.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { QrCode } from "../../../shared/ui/qr-code";

const CLAW_QR_SIZE = 240;

/**
 * The code itself: with the claw where a scanner can still read it at that size, plain in a
 * narrower place, until the picture is drawn, and when it cannot be drawn. ChatSessionPublicQr
 * loads it.
 */
@Component({
  selector: "app-public-qr-picture",
  imports: [QrCode, TranslatePipe],
  template: `
    <div #slot>
      @if (claw.value()?.halftone; as picture) {
        <img
          [width]="clawSize"
          [height]="clawSize"
          [src]="picture"
          [alt]="'chat.publicQr.clawLabel' | t"
        />
      } @else {
        <app-qr-code size="100%" [value]="url()" [label]="'chat.publicQr.label' | t" />
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    div {
      width: 100%;
      aspect-ratio: 1;
    }

    img {
      display: block;
      width: 100%;
      height: auto;
      image-rendering: pixelated;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicQrPicture {
  readonly url = input.required<string>();

  private readonly slot = viewChild.required<ElementRef<HTMLElement>>("slot");
  private readonly fitsClaw = signal(false);
  protected readonly clawSize = CLAW_QR_SIZE;
  protected readonly claw = resource({
    params: computed(() => (this.fitsClaw() ? this.url() : undefined)),
    loader: ({ params }) => createPublicShareQr(params),
  });

  constructor() {
    createResizeObserver(
      () => [this.slot().nativeElement],
      ([entry]) => this.fitsClaw.set((entry?.contentRect.width ?? 0) >= CLAW_QR_SIZE),
    );
  }
}
