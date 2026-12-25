import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import locked from "@carbon/icons/es/locked/16.js";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { PortalsModel } from "../state/portals-model";

/** The portals beside the preview: those that are open, then the permanent ones that were closed. */
@Component({
  selector: "aside[appPortalsRail]",
  imports: [IconDirective, TranslatePipe],
  template: `
    @for (portal of model().portals(); track portal.id) {
      @let active = portal.id === model().selectedPortal()?.id;
      <button
        type="button"
        class="portals-rail__item"
        [class.active]="active"
        [attr.aria-current]="active ? 'true' : null"
        (click)="model().selectPortal(portal)"
      >
        <span class="portals-rail__title" [title]="portal.title"
          ><bdi>{{ portal.title }}</bdi></span
        >
        <span class="portals-rail__port">
          {{ port(portal.port) }}
          @if (portal.permanent) {
            <span class="portals-rail__permanent" [title]="'portalsPage.permanentHint' | t">
              <svg [appIcon]="icons.locked"></svg>{{ "portalsPage.permanentLabel" | t }}
            </span>
          }
        </span>
        @if (portal.description) {
          <span class="portals-rail__description">{{ portal.description }}</span>
        }
      </button>
    }
    @for (entry of model().closedPermanent(); track entry.name) {
      @let active = entry.name === model().selectedClosed()?.name;
      <button
        type="button"
        class="portals-rail__item portals-rail__item--closed"
        [class.active]="active"
        [attr.aria-current]="active ? 'true' : null"
        (click)="model().selectClosed(entry)"
      >
        <span class="portals-rail__title" [title]="entry.title"
          ><bdi>{{ entry.title }}</bdi></span
        >
        <span class="portals-rail__port">
          {{ port(entry.port) }}
          <span class="portals-rail__permanent">{{ "portalsPage.closedLabel" | t }}</span>
        </span>
      </button>
    }
  `,
  host: { class: "portals-rail" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalsRail {
  readonly model = input.required<PortalsModel>({ alias: "appPortalsRail" });

  protected readonly icons = { locked };

  constructor() {
    const rail = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender({
      read: () => {
        const release = this.model().trackInventoryScroll(rail);
        if (release) destroyRef.onDestroy(release);
      },
    });
  }

  protected port(port: number): string {
    return t("portalsPage.portLabel", { port: String(port) });
  }
}
