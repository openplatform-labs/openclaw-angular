import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SessionRunSpinner } from "../../../shared/session-view/session-run-spinner";
import { iconFor } from "../../../shared/ui/icons";
import type { CatalogGroupsHost } from "./catalog-groups-host";
import { CatalogRow } from "./catalog-row";
import {
  toggleCatalogPage,
  type CatalogHostView,
  type CatalogPageView,
} from "./catalog-view-model";

@Directive({ selector: "ng-template[appCatalogPage]" })
class CatalogPageTemplate {
  static ngTemplateContextGuard(
    _directive: CatalogPageTemplate,
    context: unknown,
  ): context is { $implicit: CatalogPageView; child?: boolean } {
    return true;
  }
}

/** The sessions of a catalog on one computer, by project or by person when they are grouped. */
@Component({
  selector: "app-catalog-host-group",
  imports: [
    CatalogPageTemplate,
    CatalogRow,
    IconDirective,
    NgTemplateOutlet,
    SessionRunSpinner,
    TranslatePipe,
  ],
  template: `
    @if (source().heading) {
      <div
        class="sidebar-session-catalog-host__head"
        [attr.aria-label]="source().error ? source().label + ': ' + source().error : source().label"
        [attr.title]="source().error ?? source().label"
      >
        <span class="sidebar-session-group-toggle__lead" aria-hidden="true">
          <span class="sidebar-session-group-toggle__icon">
            <svg [appIcon]="icons.monitor"></svg>
          </span>
        </span>
        <span class="sidebar-session-catalog-host__label">{{ source().label }}</span>
        <span
          class="sidebar-session-catalog-host__count"
          aria-hidden="true"
          [class.sidebar-session-catalog-host__count--error]="source().error"
        >
          @if (source().error) {
            <svg [appIcon]="icons.alertTriangle"></svg>
          } @else {
            {{ source().total }}
          }
        </span>
      </div>
    }
    <div
      class="sidebar-session-catalog-host__sessions"
      role="list"
      [attr.aria-label]="source().label"
    >
      @for (group of source().groups; track group.key) {
        <div class="sidebar-session-catalog-project" role="listitem">
          <button
            type="button"
            class="sidebar-session-catalog-project__head"
            [attr.data-session-catalog-project]="group.key"
            [attr.aria-expanded]="!group.collapsed"
            [attr.title]="group.title"
            (click)="host().owner.toggleSection(group.toggleId)"
          >
            <span class="sidebar-session-catalog-project__icon" aria-hidden="true">
              <svg [appIcon]="group.collapsed ? icons.chevronRight : icons.chevronDown"></svg>
            </span>
            <span class="sidebar-session-catalog-project__label">{{ group.label }}</span>
            @if (group.collapsed && group.running) {
              <span
                class="session-run-spinner"
                role="img"
                [attr.aria-label]="'sessionsView.activeRun' | t"
              ></span>
            }
            <span class="sidebar-session-catalog-project__count" aria-hidden="true">
              {{ group.total }}
            </span>
          </button>
          @if (group.page; as page) {
            <div
              class="sidebar-session-catalog-project__sessions"
              role="list"
              [attr.aria-label]="source().label + ': ' + group.label"
            >
              <ng-container
                [ngTemplateOutlet]="rows"
                [ngTemplateOutletContext]="{ $implicit: page, child: true }"
              />
            </div>
            <ng-container
              [ngTemplateOutlet]="pagination"
              [ngTemplateOutletContext]="{ $implicit: page }"
            />
          }
        </div>
      }
      <ng-container
        [ngTemplateOutlet]="rows"
        [ngTemplateOutletContext]="{ $implicit: source().ungrouped }"
      />
    </div>
    <ng-container
      [ngTemplateOutlet]="pagination"
      [ngTemplateOutletContext]="{ $implicit: source().ungrouped }"
    />

    <ng-template #rows appCatalogPage let-page let-child="child">
      @for (row of page.rows; track row.identityKey) {
        <app-catalog-row [host]="host()" [row]="row" [projectChild]="child === true" />
      }
    </ng-template>
    <ng-template #pagination appCatalogPage let-page>
      @if (page.toggle; as toggle) {
        <div class="sidebar-session-pagination sidebar-session-pagination--catalog">
          <button
            type="button"
            class="sidebar-session-pagination__button"
            (click)="togglePage(page)"
          >
            {{ toggle.label }}
          </button>
        </div>
      }
    </ng-template>
  `,
  styleUrl: "../sessions/styles/pagination.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "sidebar-session-catalog-host",
    "[attr.data-session-catalog-host]": "source().hostId",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogHostGroup {
  readonly host = input.required<CatalogGroupsHost>();
  readonly source = input.required<CatalogHostView>();

  protected readonly icons = {
    alertTriangle: iconFor("alertTriangle"),
    chevronDown: iconFor("chevronDown"),
    chevronRight: iconFor("chevronRight"),
    monitor: iconFor("monitor"),
  };

  protected togglePage(page: CatalogPageView): void {
    toggleCatalogPage(this.host().owner, page);
  }
}
