import {
  ChangeDetectionStrategy,
  Component,
  input,
  numberAttribute,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";

export type SettingsStatusKind = "ok" | "warn" | "danger" | "accent" | "running" | "muted";

/** What state something is in: `<app-settings-status kind="ok" [label]="'x.connected' | t" />`. */
@Component({
  selector: "app-settings-status",
  template: `
    @if (dot()) {
      <span class="settings-status__dot"></span>
    }
    <span>{{ label() }}<ng-content /></span>
  `,
  styleUrl: "./styles/value.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-status", "[attr.data-kind]": "kind()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsStatus {
  readonly kind = input.required<SettingsStatusKind>();
  readonly label = input("");
  readonly dot = input(true, { transform: flag });
}

/** The value of a row that cannot be edited. Longer content goes between the tags. */
@Component({
  selector: "app-settings-value",
  template: `{{ value() }}<ng-content />`,
  styleUrl: "./styles/value.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-row__value", "[class.settings-row__value--mono]": "mono()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsValue {
  readonly value = input<string | number | null>();
  readonly mono = input(false, { transform: flag });
}

/** Says that a group has nothing to show. `live` also reads it out when it appears. */
@Component({
  selector: "app-settings-empty",
  template: `<span [attr.role]="live() ? 'status' : null">{{ message() }}<ng-content /></span>`,
  styleUrl: "./styles/value.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-empty" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsEmpty {
  readonly message = input("");
  readonly live = input(false, { transform: flag });
}

/** Rows that are still loading. Give it the number of rows that will take its place. */
@Component({
  selector: "app-settings-skeleton",
  imports: [TranslatePipe],
  template: `
    <span class="sr-only">{{ label() ?? ("common.loading" | t) }}</span>
    @for (row of places(); track row) {
      <div class="row" aria-hidden="true">
        <div class="text">
          <span class="skeleton title"></span>
          <span class="skeleton description"></span>
        </div>
        <span class="skeleton control" [class.wide]="row % 2 === 0"></span>
      </div>
    }
  `,
  host: { role: "status", "aria-busy": "true" },
  styles: `
    :host {
      --skeleton-base: var(--skeleton-base-raised);

      display: block;
      width: 100%;
    }

    .row {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      justify-content: space-between;
      box-sizing: border-box;
      min-height: var(--list-row-min-height);
      padding: var(--list-row-padding);
    }

    .text {
      display: grid;
      flex: 1;
      gap: 6px;
      min-width: 0;
    }

    .title {
      width: min(42%, 220px);
      height: 14px;
    }

    .description {
      width: min(72%, 420px);
      height: 11px;
    }

    .row:nth-of-type(3n + 2) .title {
      width: min(34%, 180px);
    }

    .row:nth-of-type(3n) .description {
      width: min(58%, 340px);
    }

    .control {
      flex: none;
      width: 72px;
      height: 30px;
    }

    .wide {
      width: 104px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSkeleton {
  /** What is loading. By default "Loading…". */
  readonly label = input<string>();
  readonly rows = input(3, { transform: numberAttribute });

  protected places(): number[] {
    return Array.from({ length: Math.max(1, this.rows()) }, (_, index) => index);
  }
}
