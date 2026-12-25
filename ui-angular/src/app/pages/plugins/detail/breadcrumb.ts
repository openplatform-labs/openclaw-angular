import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  CdsBreadcrumb,
  CdsBreadcrumbItem,
  CdsBreadcrumbLink,
} from "../../../shared/carbon/elements/breadcrumb";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The list a plugin, skill or template belongs to, and its name. `back` leaves out new tabs. */
@Component({
  selector: "app-plugin-detail-breadcrumb",
  imports: [CdsBreadcrumb, CdsBreadcrumbItem, CdsBreadcrumbLink, TranslatePipe],
  template: `
    <cds-breadcrumb noTrailingSlash [attr.aria-label]="'pluginsPage.breadcrumb' | t">
      <cds-breadcrumb-item>
        <cds-breadcrumb-link
          class="plugins-settings-breadcrumb__parent"
          [href]="backHref()"
          (click)="open($event)"
          >{{ backLabel() }}</cds-breadcrumb-link
        >
      </cds-breadcrumb-item>
      <cds-breadcrumb-item>
        <cds-breadcrumb-link
          class="plugins-settings-breadcrumb__current"
          isCurrentPage
          aria-current="page"
          >{{ name() }}</cds-breadcrumb-link
        >
      </cds-breadcrumb-item>
    </cds-breadcrumb>
  `,
  styleUrl: "./styles/shell.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugins-settings-breadcrumb" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginDetailBreadcrumb {
  readonly name = input.required<string>();
  readonly backHref = input.required<string>();
  readonly backLabel = input.required<string>();
  readonly back = output();

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, () => this.back.emit());
  }
}
