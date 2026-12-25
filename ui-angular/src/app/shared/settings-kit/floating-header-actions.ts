import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { shellLayoutOwnerForHost } from "@ui/app/shell-layout-owner.ts";

/**
 * Puts the actions of a page into the header of the phone layout, and leaves them in the page while
 * the shell has no place for them there:
 *
 *     <app-floating-header-actions><button appIconButton … ></button></app-floating-header-actions>
 *
 * The same elements move, so an open menu or a file input inside keeps its state. For another look in
 * the page, mark that part with `data-header-fallback`; the rest then shows in the header only.
 */
@Component({
  selector: "app-floating-header-actions",
  template: `
    <div class="fallback" [hidden]="floating()"><ng-content select="[data-header-fallback]" /></div>
    <div #actions class="actions"><ng-content /></div>
  `,
  host: { "[class.floating]": "floating()" },
  styles: `
    :host,
    .actions,
    .fallback:not([hidden]) {
      display: contents;
    }

    .fallback:not(:empty) + .actions {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FloatingHeaderActions {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly actions = viewChild.required<ElementRef<HTMLElement>>("actions");
  protected readonly floating = signal(false);

  constructor() {
    let actions: HTMLElement | undefined;
    afterRenderEffect({
      write: () => {
        actions = this.actions().nativeElement;
        const place = shellLayoutOwnerForHost(this.host)?.headerActionsSlot() ?? this.host;
        if (actions.parentElement !== place) place.append(actions);
        this.floating.set(place !== this.host);
      },
    });
    inject(DestroyRef).onDestroy(() => actions?.remove());
  }
}
