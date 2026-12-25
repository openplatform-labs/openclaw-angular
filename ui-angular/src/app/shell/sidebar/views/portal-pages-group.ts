import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import {
  portalDirectory,
  portalPinKey,
  portalSidebarEntry,
} from "@ui/lib/portals/portal-directory.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";

/** The open portals in the menu of all pages, each drawn by `renderEntry` from its sidebar entry. */
@Component({
  selector: "app-portal-pages-group",
  imports: [NgTemplateOutlet],
  template: `
    @for (entry of entries(); track entry) {
      @if ($first) {
        <span class="sidebar-pages-menu__separator" aria-hidden="true"></span>
      }
      <ng-container
        [ngTemplateOutlet]="renderEntry()"
        [ngTemplateOutletContext]="{ $implicit: entry }"
      />
    }
  `,
  styles: `
    .sidebar-pages-menu__separator {
      display: block;
      height: 1px;
      margin: 6px 4px;
      background: var(--border);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalPagesGroup {
  readonly renderEntry = input.required<TemplateRef<{ $implicit: string }>>();

  private readonly directory = portalDirectory(inject(APPLICATION_CONTEXT).gateway);
  private readonly portals = storeSignal(this.directory, () => this.directory.portals);

  protected readonly entries = computed(() =>
    this.portals()
      .toSorted((left, right) => left.title.localeCompare(right.title))
      .map((portal) => portalSidebarEntry(portalPinKey(portal))),
  );
}
