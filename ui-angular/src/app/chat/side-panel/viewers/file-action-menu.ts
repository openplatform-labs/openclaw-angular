import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type OverlayPlacement } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import type { IconData } from "../../../shared/ui/icons";
import { fileMenuItems } from "./file-action-view";
import { fileSessionMenu, type FileAction } from "./file-actions";
import type { FileSessionAttachment } from "./file-session-attachment";

/** A button and its menu for commands of a file. Without a command there is no button. */
@Component({
  selector: "app-file-action-menu",
  imports: [IconDirective, Menu, MenuTrigger, Tooltip],
  template: `
    @if (actions().length) {
      <button
        #button
        type="button"
        [class]="triggerClass()"
        [disabled]="disabled()"
        [attr.aria-label]="label()"
        [appTooltip]="label()"
        [appMenuTrigger]="menu"
      >
        <svg [appIcon]="icon()"></svg>
        @if (chevron()) {
          <svg class="session-panel-rail__chevron" [appIcon]="chevronIcon"></svg>
        }
      </button>
      <app-menu
        #menu
        panelClass="sidebar-file-view__menu"
        [label]="label()"
        [placement]="placement()"
        [items]="items()"
        [(open)]="open"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileActionMenu {
  readonly label = input.required<string>();
  readonly actions = input.required<readonly FileAction[]>();
  readonly icon = input<IconData>(iconData.moreHorizontal);
  /** Other icons for single commands, by their id. */
  readonly icons = input<Readonly<Record<string, IconData>>>({});
  readonly chevron = input(false, { transform: booleanAttribute });
  readonly disabled = input(false);
  readonly triggerClass = input("session-panel-rail__button sidebar-file-view__action");
  readonly placement = input<OverlayPlacement>();
  readonly open = model(false);

  /** The button, for the focus. */
  readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("button");
  protected readonly chevronIcon = iconData.chevronDown;
  protected readonly items = computed(() => fileMenuItems(this.actions(), this.icons()));
}

/** The menu beside a file that is not shown as text. Source: chat-file-session-menu.tsx. */
@Component({
  selector: "app-file-session-menu",
  imports: [FileActionMenu, TranslatePipe],
  template: `
    <app-file-action-menu
      [label]="'chat.detailPanel.moreFileActions' | t"
      [actions]="actions()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileSessionMenu {
  readonly attachment = input.required<FileSessionAttachment>();
  /** Offers the source of the file. */
  readonly onViewSource = input<() => void>();

  protected readonly actions = computed(() =>
    fileSessionMenu(this.attachment(), this.onViewSource()),
  );
}
