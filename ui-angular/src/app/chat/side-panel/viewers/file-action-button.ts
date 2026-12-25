import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import type { IconData } from "../../../shared/ui/icons";
import { fileActionIcon } from "./file-action-view";
import type { FileAction } from "./file-actions";

/**
 * One command in the bar of a file. Source: FileAction of chat-sidebar-file-chrome.tsx.
 *
 *     <app-file-action-button [action]="toolbar.wrap()" />
 */
@Component({
  selector: "app-file-action-button",
  imports: [IconDirective, Tooltip],
  template: `
    <button
      type="button"
      class="session-panel-rail__button sidebar-file-view__action"
      [class.copied]="action().feedback === 'copied'"
      [attr.data-accent]="accent()"
      [attr.aria-label]="action().label"
      [attr.aria-pressed]="action().checked"
      [appTooltip]="tooltip() ? action().label : null"
      [disabled]="action().disabled ?? false"
      (click)="action().run()"
    >
      <svg [appIcon]="shownIcon()"></svg>
    </button>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileActionButton {
  readonly action = input.required<FileAction>();
  readonly icon = input<IconData>();
  /** Marks a setting that differs from the usual one. */
  readonly accent = input<boolean | null>(null);
  readonly tooltip = input(true);

  protected readonly shownIcon = computed(() => this.icon() ?? fileActionIcon(this.action()));
}
