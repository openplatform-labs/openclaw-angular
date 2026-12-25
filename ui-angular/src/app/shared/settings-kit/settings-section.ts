import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";

/**
 * The heading of a section, for places without SettingsSection. Markup goes into `[data-section-heading]`
 * and `[data-section-description]`, buttons into `[data-section-action]`. Parts without content take no space.
 */
@Component({
  selector: "app-settings-section-header",
  template: `
    <div class="settings-section__copy">
      <h2 class="settings-section__heading">
        <ng-container>{{ heading() }}</ng-container>
        <ng-content select="[data-section-heading]" />
        @if (counted()) {
          <span class="settings-count">{{ count() }}</span>
        }
      </h2>
      <p class="settings-section__desc">
        <ng-container>{{ description() }}</ng-container>
        <ng-content select="[data-section-description]" />
      </p>
    </div>
    <div class="settings-section__actions"><ng-content select="[data-section-action]" /></div>
  `,
  styleUrl: "./styles/section.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-section__header" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSectionHeader {
  readonly heading = input("");
  readonly description = input<string | null>();
  readonly count = input<number | null>();

  protected readonly counted = computed(() => {
    const count = this.count();
    return count !== undefined && count !== null;
  });
}

/** The card around rows that belong together. It draws nothing while it is empty. */
@Component({
  selector: "app-settings-group",
  template: `<ng-content />`,
  styleUrl: "./styles/section.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-group" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsGroup {}

/**
 * A heading with a card of rows below it:
 *
 *     <app-settings-section [heading]="'x.voices' | t" [description]="'x.voicesHint' | t" [count]="3">
 *       <cds-button data-section-action size="sm">…</cds-button>
 *       <app-inline-alert data-section-notice tone="danger">…</app-inline-alert>
 *       <app-settings-row … />
 *     </app-settings-section>
 *
 * `[data-section-notice]` stands between the heading and the card, `[data-section-footer]` below the card.
 */
@Component({
  selector: "app-settings-section",
  imports: [SettingsGroup, SettingsSectionHeader],
  template: `
    <app-settings-section-header
      [heading]="heading()"
      [description]="description()"
      [count]="count()"
    >
      <ng-content select="[data-section-heading]" ngProjectAs="[data-section-heading]" />
      <ng-content select="[data-section-description]" ngProjectAs="[data-section-description]" />
      <ng-content select="[data-section-action]" ngProjectAs="[data-section-action]" />
    </app-settings-section-header>
    <ng-content select="[data-section-notice]" />
    <app-settings-group><ng-content /></app-settings-group>
    <ng-content select="[data-section-footer]" />
  `,
  host: { class: "settings-section" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSection {
  readonly heading = input("");
  readonly description = input<string | null>();
  /** Beside the heading, for example how many rows there are. */
  readonly count = input<number | null>();
}
