import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SelectPicker } from "../../../shared/select/select-picker";
import { iconFor } from "../../../shared/ui/icons";
import { SidebarSessionFilterPopover } from "./sidebar-session-filter-popover";

export type SidebarSectionFilterPicker = {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
};

/** The functions may read signals. */
export type SectionFilterOptions = {
  readonly label: string;
  readonly resetLabel: string;
  readonly resetId?: string;
  readonly pickers: () => readonly SidebarSectionFilterPicker[];
  readonly filtered: () => boolean;
  readonly onReset: () => void;
};

/**
 * The panel with the filters of a section. `commit` gets every change and decides whether it still
 * counts; it closes the panel afterwards. For a menu of the sidebar it is
 *
 *     (update) => {
 *       if (menus.peopleFilterMenuPosition === position) {
 *         update();
 *         menus.closePositionedMenu("peopleFilter", { restoreFocus: true });
 *       }
 *     }
 */
@Component({
  selector: "app-section-filter-popover",
  imports: [SelectPicker, SidebarSessionFilterPopover],
  template: `
    <openclaw-sidebar-session-filter-popover
      class="sidebar-session-sort-menu sidebar-people-filter-menu"
      [anchor]="anchor()"
      [label]="options().label"
      (close)="close.emit($event)"
    >
      <div class="sidebar-session-menu-section">
        @for (picker of options().pickers(); track picker.id) {
          <openclaw-select-picker
            variant="submenu"
            [sheet]="sheet"
            [showOptionTooltips]="false"
            [triggerId]="picker.id"
            [label]="picker.label"
            [value]="picker.value"
            [options]="picker.options"
            (valueChange)="choose(picker, $event)"
          />
        }
      </div>
      @if (options().filtered()) {
        <footer class="sidebar-session-menu-footer">
          <button
            type="button"
            class="sidebar-session-filter-footer"
            [attr.id]="options().resetId"
            (click)="commit()(options().onReset)"
          >
            {{ options().resetLabel }}
          </button>
        </footer>
      }
    </openclaw-sidebar-session-filter-popover>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionFilterPopover {
  readonly options = input.required<SectionFilterOptions>();
  readonly anchor = input.required<HTMLElement | null>();
  readonly commit = input.required<(update: () => void) => void>();
  /** Whether the owner has to put the focus back. */
  readonly close = output<boolean>();

  /** On a small screen the choices of a picker take the place of the panel. */
  protected readonly sheet = isMobileNavLayout();

  protected choose(picker: SidebarSectionFilterPicker, value: string): void {
    this.commit()(() => picker.onChange(value));
  }
}

/** A button with the filters of a section, for a page that has them without the sidebar. */
@Component({
  selector: "app-section-filter",
  imports: [IconDirective, SectionFilterPopover],
  template: `
    <button
      #trigger
      type="button"
      class="sidebar-session-toolbar__button sidebar-session-sort"
      aria-haspopup="dialog"
      [class.sidebar-session-sort--filtered]="options().filtered()"
      [attr.aria-label]="options().label"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <svg [appIcon]="icon"></svg>
    </button>
    @if (open()) {
      <app-section-filter-popover
        [options]="options()"
        [anchor]="trigger"
        [commit]="commit(trigger)"
        (close)="closeWith($event, trigger)"
      />
    }
  `,
  styleUrls: ["../frame/styles/panel-header.css", "./styles/section-actions.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionFilter {
  readonly options = input.required<SectionFilterOptions>();

  protected readonly icon = iconFor("listFilter");
  protected readonly open = signal(false);

  protected commit(trigger: HTMLElement): (update: () => void) => void {
    return (update) => {
      update();
      this.closeWith(true, trigger);
    };
  }

  protected closeWith(restoreFocus: boolean, trigger: HTMLElement): void {
    this.open.set(false);
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
    }
  }
}
