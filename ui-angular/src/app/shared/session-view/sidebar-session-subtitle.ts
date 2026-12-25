import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { resolveToolDisplayIcon } from "@ui/lib/chat/tool-display-icon.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../carbon/icon.directive";
import { Tooltip } from "../floating/tooltip.directive";
import { iconFor } from "../ui/icons";

/** The second line of a row: what the session does now, or its last message. */
@Component({
  selector: "app-sidebar-session-subtitle",
  imports: [IconDirective, Tooltip],
  template: `
    @if (subtitle(); as subtitle) {
      @if (tool(); as tool) {
        <span
          class="sidebar-session-tool"
          role="img"
          [attr.aria-label]="tool.label"
          [appTooltip]="tool.label"
          [appTooltipOptions]="{ describe: false }"
        >
          <svg [appIcon]="tool.icon"></svg>
        </span>
      }
      <span
        class="sidebar-recent-session__subtitle"
        [class.sidebar-recent-session__subtitle--narration]="narration()"
        >{{ subtitle }}</span
      >
    }
  `,
  styles: `
    .sidebar-session-tool {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 14px;
      width: 14px;
      height: 14px;
      color: var(--muted);

      & > svg {
        width: 13px;
        height: 13px;
        stroke-width: 2px;
      }
    }

    .sidebar-recent-session__subtitle {
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: calc(12.5px * var(--control-ui-text-scale));
      line-height: 18px;
      letter-spacing: 0;
      color: var(--session-row-muted, var(--muted));
    }

    .sidebar-recent-session__subtitle--narration {
      animation: sidebar-narration-arrive var(--duration-fast) ease-out;
    }

    @keyframes sidebar-narration-arrive {
      from {
        opacity: 0.45;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSessionSubtitle {
  readonly subtitle = input<string>();
  readonly narration = input<string>();
  readonly toolName = input<string>();

  protected readonly tool = computed(() => {
    const name = this.toolName();
    return name
      ? {
          label: `${t("chat.toolCards.tool")}: ${name}`,
          icon: iconFor(resolveToolDisplayIcon(name)),
        }
      : null;
  });
}
