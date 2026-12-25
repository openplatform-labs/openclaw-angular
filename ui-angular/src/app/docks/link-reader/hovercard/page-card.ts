import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ControlUiLinkPreview } from "@openclaw-src/gateway/control-ui-contract.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

export type PageCardView = {
  readonly href: string;
  readonly fallbackTitle: string;
  readonly preview: ControlUiLinkPreview;
  /** Grows in place; each failure renders the card anew. */
  readonly failedImages: ReadonlySet<string>;
  readonly failed: (src: string) => void;
  readonly position: () => void;
};

export function pageTitle({ href, fallbackTitle, preview }: PageCardView): string {
  return preview.title || fallbackTitle || new URL(href).host;
}

@Component({
  selector: "app-link-page-card",
  imports: [IconDirective, TranslatePipe],
  template: `
    @let page = value();
    <header class="link-hovercard__header">
      <span class="link-hovercard__identity">
        @if (favicon(); as src) {
          <img [src]="src" alt="" (error)="page.failed(src)" (load)="page.position()" />
        } @else {
          <svg [appIcon]="globeIcon"></svg>
        }
        <span>{{ host() }}</span>
      </span>
      <a
        class="link-hovercard__open"
        [href]="page.href"
        target="_blank"
        rel="noopener noreferrer"
        data-link-reader-external=""
        (click)="$event.stopPropagation()"
      >
        {{ "browser.openExternal" | t }}
        <svg [appIcon]="externalIcon"></svg>
      </a>
    </header>
    @if (image(); as src) {
      <img
        class="link-hovercard__image"
        [src]="src"
        alt=""
        (error)="page.failed(src)"
        (load)="page.position()"
      />
    }
    <section class="link-hovercard__body">
      <div class="link-hovercard__title">{{ title() }}</div>
      @if (page.preview.description; as description) {
        <p class="link-hovercard__description">{{ description }}</p>
      }
    </section>
  `,
  styleUrl: "./styles/link-hovercard.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageCard {
  readonly value = input.required<PageCardView>();

  protected readonly globeIcon = iconFor("globe");
  protected readonly externalIcon = iconFor("externalLink");
  protected readonly host = computed(() => new URL(this.value().href).host);
  protected readonly title = computed(() => pageTitle(this.value()));
  protected readonly image = computed(() => this.usable(this.value().preview.imageDataUrl));
  protected readonly favicon = computed(() => this.usable(this.value().preview.faviconDataUrl));

  private usable(source: string | undefined): string | undefined {
    return source && !this.value().failedImages.has(source) ? source : undefined;
  }
}
