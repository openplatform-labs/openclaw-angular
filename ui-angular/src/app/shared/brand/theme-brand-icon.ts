import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ThemeBranding } from "@openclaw/gateway-protocol/theme";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../carbon/icon.directive";
import { pluginThemeArtwork, themeBranding } from "./theme-branding";

/**
 * The icon that a theme plugin brings along, or the neutral mark. It fills the element around it.
 * Without `branding` it follows the current theme.
 */
@Component({
  selector: "openclaw-theme-brand-icon",
  imports: [IconDirective],
  template: `
    @if (artwork.value(); as source) {
      <img class="brand-icon" alt="" [src]="source" />
    } @else {
      <svg [appIcon]="mark"></svg>
    }
  `,
  styles: `
    openclaw-theme-brand-icon {
      display: inline-flex;
      width: 100%;
      height: 100%;
    }

    openclaw-theme-brand-icon > img,
    openclaw-theme-brand-icon > svg {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeBrandIcon {
  readonly branding = input<ThemeBranding>();

  protected readonly mark = iconData.mark;
  private readonly current = themeBranding();
  protected readonly artwork = pluginThemeArtwork(() => {
    const branding = this.branding() ?? this.current();
    return branding.artwork?.icons?.[branding.brandIcon]?.url;
  });
}

/**
 * The icon of the current theme: OpenClaw's lobster, the neutral mark or a plugin's own icon.
 * Content in the element replaces the lobster. Size the element, or the icon in it.
 */
@Component({
  selector: "openclaw-theme-branding-icon",
  imports: [IconDirective, ThemeBrandIcon],
  template: `
    @let id = shown().brandIcon;
    @if (id === "claw") {
      <ng-content><svg [appIcon]="lobster"></svg></ng-content>
    } @else if (id === "mark") {
      <svg [appIcon]="mark"></svg>
    } @else {
      <openclaw-theme-brand-icon [branding]="shown()" />
    }
  `,
  styles: `
    openclaw-theme-branding-icon {
      display: contents;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeBrandingIcon {
  readonly branding = input<ThemeBranding>();

  protected readonly lobster = iconData.lobster;
  protected readonly mark = iconData.mark;
  private readonly current = themeBranding();
  protected readonly shown = computed(() => this.branding() ?? this.current());
}
