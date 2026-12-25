import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { mediaQuery } from "../../shared/settings-kit/media-query";
import { HeaderSearchField } from "../../shared/ui/header-search";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";

/** A button that turns into a field. On a phone the field is always there. */
@Component({
  selector: "app-dashboard-search",
  imports: [HeaderSearchField, IconButton, IconDirective, TranslatePipe],
  template: `
    @if (open() || query() || phone()) {
      <label class="dashboards-search" [class.dashboards-search--plain]="phone() && !query()">
        <span class="dashboards-search__icon" aria-hidden="true">
          <svg [appIcon]="searchIcon"></svg>
        </span>
        <input
          #field
          appHeaderSearchField
          [label]="'dashboardsPage.searchLabel' | t"
          [placeholder]="'dashboardsPage.searchPlaceholder' | t"
          [query]="query()"
          [autoFocus]="open()"
          (queryChange)="queryChange.emit($event)"
          (focus)="open.set(true)"
          (closed)="close()"
        />
        @if (!phone() || query()) {
          <button
            appIconButton
            [size]="28"
            [icon]="closeIcon"
            [label]="'dashboardsPage.closeSearch' | t"
            [tooltip]="false"
            (click)="close()"
          ></button>
        }
      </label>
    } @else {
      <button
        #toggle
        appIconButton
        [icon]="searchIcon"
        [label]="'dashboardsPage.searchLabel' | t"
        (click)="open.set(true)"
      ></button>
    }
  `,
  styles: `
    :host {
      display: flex;
      min-width: 0;
    }

    .dashboards-search {
      display: flex;
      align-items: center;
      width: min(280px, calc(100vw - 140px));
      height: 32px;
      padding-inline-end: 4px;
      border-radius: var(--field-radius);
      background: var(--field-bg);
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      cursor: text;

      &:focus-within {
        outline: var(--control-ui-focus-ring);
      }
    }

    .dashboards-search__icon {
      display: grid;
      flex: none;
      place-items: center;
      width: 32px;

      svg {
        width: 14px;
        height: 14px;
      }
    }

    @media (max-width: 768px) {
      :host {
        flex: 1;
      }

      .dashboards-search {
        flex: 1;
        width: auto;
      }

      .dashboards-search--plain {
        padding-inline-end: var(--space-3);
      }
    }

    @media (forced-colors: active) {
      .dashboards-search {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardSearch {
  readonly query = input.required<string>();
  readonly queryChange = output<string>();

  protected readonly searchIcon = iconFor("search");
  protected readonly closeIcon = iconFor("x");
  protected readonly phone = mediaQuery("(max-width: 768px)");
  protected readonly open = signal(false);
  private readonly toggle = viewChild<string, ElementRef<HTMLElement>>("toggle", {
    read: ElementRef,
  });
  private readonly field = viewChild<string, ElementRef<HTMLElement>>("field", {
    read: ElementRef,
  });
  private readonly injector = inject(Injector);

  protected close(): void {
    this.queryChange.emit("");
    this.open.set(false);
    // The button that was used is gone by then.
    afterNextRender(
      () => (this.toggle() ?? this.field())?.nativeElement.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
}
