import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor, type IconName } from "../ui/icons";

/**
 * An icon that a plugin supplies as an address, in the colour of the text around it. It is only a
 * mask, so nothing in the file can run. Without an address, and when the browser cannot decode it,
 * the icon with the given name is shown.
 */
@Component({
  selector: "app-plugin-svg-icon",
  imports: [IconDirective],
  template: `
    @if (mask(); as mask) {
      <i class="session-css-icon" [style.mask-image]="mask"></i>
      <img alt="" hidden [attr.src]="iconSvg()" (error)="failed.set(true)" />
    } @else {
      <svg [appIcon]="glyph()"></svg>
    }
  `,
  host: { "aria-hidden": "true", "[style.--plugin-svg-icon-size.px]": "size()" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    i,
    svg {
      display: block;
      width: var(--plugin-svg-icon-size);
      height: var(--plugin-svg-icon-size);
    }

    i {
      background: currentColor;
      mask: center / contain no-repeat;
    }

    @media (forced-colors: active) {
      i {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSvgIcon {
  readonly icon = input.required<IconName>();
  readonly iconSvg = input<string>();
  readonly size = input(15);
  readonly filled = input(false, { transform: flag });

  protected readonly failed = linkedSignal({ source: this.iconSvg, computation: () => false });
  protected readonly mask = computed(() => {
    const source = this.iconSvg();
    return source && !this.failed() ? `url("${cssUrl(source)}")` : null;
  });
  protected readonly glyph = computed(() => iconFor(this.icon(), { filled: this.filled() }));
}

/** Only what would end the CSS string; everything else in the address stays as it is. */
function cssUrl(source: string): string {
  return source.replace(/["\\\n\r\f]/gu, encodeURIComponent);
}
