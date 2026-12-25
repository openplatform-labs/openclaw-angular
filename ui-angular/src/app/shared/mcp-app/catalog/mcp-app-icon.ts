import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
} from "@angular/core";
import { isQuestionThumbnail } from "@openclaw/gateway-protocol/question-media";
import type { McpAppIcon as AdvertisedIcon } from "@openclaw-src/shared/mcp-app-extensions.js";
import { PluginArtwork } from "../../cards/plugin-artwork";
import { IconDirective } from "../../carbon/icon.directive";
import { iconFor } from "../../ui/icons";

/**
 * The picture of an app: that of its plugin, else the first of its own that is safe to show and fits
 * the theme, else a puzzle piece. Its size is `--mcp-app-icon-size`.
 */
@Component({
  selector: "app-mcp-app-icon",
  imports: [IconDirective, NgTemplateOutlet, PluginArtwork],
  template: `
    <ng-template #own>
      @if (picture(); as picture) {
        <img class="mcp-app-icon" alt="" referrerpolicy="no-referrer" [src]="picture" />
      } @else {
        <svg [appIcon]="puzzle"></svg>
      }
    </ng-template>
    @if (pluginId(); as id) {
      <app-plugin-artwork [pluginId]="id">
        <ng-container [ngTemplateOutlet]="own" />
      </app-plugin-artwork>
    } @else {
      <ng-container [ngTemplateOutlet]="own" />
    }
  `,
  styles: `
    :host {
      --plugin-artwork-size: var(--mcp-app-icon-size, 20px);

      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
    }

    img {
      width: var(--mcp-app-icon-size, 20px);
      height: var(--mcp-app-icon-size, 20px);
      object-fit: contain;
    }

    svg {
      width: min(var(--mcp-app-icon-size, 20px), 16px);
      height: min(var(--mcp-app-icon-size, 20px), 16px);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppIcon {
  readonly icons = input.required<readonly AdvertisedIcon[]>();
  readonly pluginId = input<string>();

  private readonly root = inject(DOCUMENT).documentElement;
  protected readonly puzzle = iconFor("puzzle");
  protected readonly picture = computed(
    () =>
      this.icons().find(
        ({ src, theme }) =>
          (!theme || theme === this.root.dataset["themeMode"]) && isQuestionThumbnail(src),
      )?.src,
  );
}
