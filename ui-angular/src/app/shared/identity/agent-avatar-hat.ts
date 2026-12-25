import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { isThemeAvatarHatId, type ThemeBranding } from "@openclaw/gateway-protocol/theme";
import { ArtDirective } from "../brand/art.directive";
import { AVATAR_HATS } from "../brand/artwork/hats";
import { pluginThemeArtwork } from "../brand/theme-branding";

/** Artwork that a theme plugin serves. Nothing shows while it loads or when that fails. */
@Component({
  selector: "app-plugin-avatar-hat",
  template: `
    @if (artwork.value(); as source) {
      <img class="identity-avatar__hat-img" alt="" [src]="source" />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    img {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PluginAvatarHat {
  readonly url = input.required<string>();
  protected readonly artwork = pluginThemeArtwork(this.url);
}

/** The hat that the theme puts on some agents. */
@Component({
  selector: "app-agent-avatar-hat",
  imports: [ArtDirective, PluginAvatarHat],
  template: `
    @if (builtin(); as art) {
      <span class="identity-avatar__hat-art" [appArt]="art"></span>
    } @else if (pluginUrl(); as url) {
      <app-plugin-avatar-hat [url]="url" />
    }
  `,
  styles: `
    span {
      display: contents;
    }
  `,
  host: {
    class: "identity-avatar__hat",
    "[class]": '"identity-avatar__hat--" + hat()',
    "aria-hidden": "true",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentAvatarHat {
  readonly hat = input.required<string>();
  readonly branding = input.required<ThemeBranding>();

  protected readonly builtin = computed(() => {
    const hat = this.hat();
    return isThemeAvatarHatId(hat) ? AVATAR_HATS[hat] : undefined;
  });
  protected readonly pluginUrl = computed(() => this.branding().artwork?.hats?.[this.hat()]?.url);
}
