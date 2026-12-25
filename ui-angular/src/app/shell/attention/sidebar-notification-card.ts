import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { iconFor, type IconData } from "../../shared/ui/icons";
import { RelativeTime } from "../../shared/ui/relative-time";
import { SidebarAttentionFocusTarget } from "../approvals/sidebar-attention-focus";

registerEnglishCatalog(registerSidebarAttentionEnglish);

/** Removes a row of the inbox: `<button appSidebarDismiss [itemLabel]="title" (dismiss)="…">`. */
@Component({
  selector: "button[appSidebarDismiss]",
  imports: [IconDirective],
  hostDirectives: [SidebarAttentionFocusTarget],
  template: `<svg [appIcon]="icon"></svg>`,
  host: {
    type: "button",
    class: "sidebar-issues-panel__dismiss",
    "[attr.aria-label]": "label()",
    "[attr.aria-busy]": 'dismissing() ? "true" : null',
    "[disabled]": "disabled() || dismissing()",
    "(click)": "press($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarDismissButton {
  readonly itemLabel = input.required<string>();
  readonly dismissing = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly dismiss = output();

  protected readonly icon = iconFor("x");
  protected readonly label = computed(() => t("attention.dismissItem", { item: this.itemLabel() }));

  protected press(event: Event): void {
    // It is inside a summary, which would open the details.
    event.preventDefault();
    event.stopPropagation();
    this.dismiss.emit();
  }
}

/** The name of a row and its age. */
@Component({
  selector: "app-sidebar-row-heading",
  imports: [RelativeTime],
  template: `
    <span class="sidebar-issues-panel__entity" [attr.title]="title()">{{ title() }}</span>
    @if (timestampMs(); as timestampMs) {
      <app-relative-time class="sidebar-issues-panel__age" [timestampMs]="timestampMs" />
    }
  `,
  host: { class: "sidebar-issues-panel__heading-row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRowHeading {
  readonly title = input.required<string>();
  readonly timestampMs = input<number | null>();
}

/**
 * A row of the inbox that opens to show its content:
 *
 *     <app-sidebar-notification-card [title]="…" [detail]="…" [icon]="icon">…</app-sidebar-notification-card>
 *
 * An element with `sidebarCardIcon` stands in for the icon.
 */
@Component({
  selector: "app-sidebar-notification-card",
  imports: [IconDirective, SidebarAttentionFocusTarget, SidebarDismissButton, SidebarRowHeading],
  template: `
    <details
      #details
      class="sidebar-issues-panel__details"
      [class.sidebar-issues-panel__details--error]="severity() === 'error'"
      [class.sidebar-issues-panel__details--warning]="severity() === 'warning'"
      (toggle)="expandedChange.emit(details.open)"
    >
      <summary
        appSidebarAttentionFocus="row"
        class="sidebar-issues-panel__summary"
        data-issue-row-focus
      >
        <span class="sidebar-issues-panel__icon" aria-hidden="true">
          @if (icon(); as icon) {
            <svg [appIcon]="icon"></svg>
          }
          <ng-content select="[sidebarCardIcon]" />
        </span>
        <span class="sidebar-issues-panel__content">
          <app-sidebar-row-heading [title]="title()" [timestampMs]="timestampMs()" />
          <span
            class="sidebar-issues-panel__state"
            [attr.title]="detail()"
            [attr.role]="detailRole()"
            >{{ detail() }}</span
          >
        </span>
        @if (dismissible()) {
          <button
            appSidebarDismiss
            [itemLabel]="title()"
            [dismissing]="dismissing()"
            [disabled]="dismissDisabled()"
            (dismiss)="dismiss.emit()"
          ></button>
        }
      </summary>
      <div class="sidebar-issues-panel__body"><ng-content /></div>
    </details>
  `,
  styleUrl: "./styles/sidebar-issues-rows.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarNotificationCard {
  readonly title = input.required<string>();
  readonly detail = input.required<string>();
  readonly detailRole = input<"alert">();
  readonly timestampMs = input<number | null>();
  readonly icon = input<IconData>();
  readonly severity = input<"error" | "warning">();
  /** Shows the button that removes the row. */
  readonly dismissible = input(false, { transform: booleanAttribute });
  readonly dismissing = input(false, { transform: booleanAttribute });
  readonly dismissDisabled = input(false, { transform: booleanAttribute });
  readonly dismiss = output();
  readonly expandedChange = output<boolean>();
}
