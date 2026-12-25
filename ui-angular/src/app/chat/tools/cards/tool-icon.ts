import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { iconData, type IconName } from "@ui/components/icon-data.ts";
import type { PluginToolIcons } from "@ui/pages/chat/chat-tool-icon-controller.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { useToolCardStyles } from "./tool-card-styles";

const DIAGONAL_ICONS = new Set<string>(["pencil", "penLine", "key", "wrench", "paperclip"]);

const isIconName = (name: string): name is IconName => Object.hasOwn(iconData, name);

/** The icon of a tool: the picture of its plugin, else the original icon with that name. */
@Component({
  selector: "openclaw-chat-tool-icon",
  imports: [IconDirective],
  template: `
    @if (artwork(); as artwork) {
      @if (artwork.branding) {
        <img
          class="chat-tool-brand-icon"
          alt=""
          aria-hidden="true"
          [src]="artwork.url"
          (error)="artwork.onError()"
        />
      } @else {
        <span
          class="chat-tool-activity-icon"
          aria-hidden="true"
          [style.mask-image]="mask(artwork.url)"
        >
          <img hidden alt="" [src]="artwork.url" (error)="artwork.onError()" />
        </span>
      }
    } @else {
      <svg [appIcon]="icon()" [class.chat-tool-icon--diagonal]="diagonal()"></svg>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatToolIcon {
  readonly name = input.required<string>();
  readonly tool = input<{ toolName: string; pluginToolIcons?: PluginToolIcons }>();

  protected readonly artwork = computed(() => {
    const tool = this.tool();
    return tool?.pluginToolIcons?.get(tool.toolName);
  });
  private readonly iconName = computed((): IconName => {
    const name = this.name();
    return isIconName(name) ? name : "puzzle";
  });
  protected readonly icon = computed(() => iconData[this.iconName()]);
  protected readonly diagonal = computed(() => DIAGONAL_ICONS.has(this.iconName()));

  constructor() {
    useToolCardStyles();
  }

  protected mask(url: string): string {
    return `url("${url}")`;
  }
}
