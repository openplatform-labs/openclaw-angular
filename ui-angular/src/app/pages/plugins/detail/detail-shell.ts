import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { SettingsSectionHeader } from "../../../shared/settings-kit/settings-section";
import { PluginDetailBreadcrumb } from "./breadcrumb";
import { PluginReadme } from "./readme";
import { PluginReadmeWell } from "./readme-well";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Gets the heading once it is drawn, for example to focus it. The answer runs when it leaves. */
export type RegisterDetailHeading = (heading: HTMLHeadingElement) => void | (() => void);

/**
 * The page of one plugin, skill or template: the way back, picture, name and actions, then what it
 * contains beside its facts. Its parts go into slots:
 *
 *     <app-plugin-detail-shell headingId="x" [name]="name()" backHref="…" backLabel="…" (back)="…">
 *       <app-plugin-art-tile data-detail-icon … />
 *       <app-plugin-publisher data-detail-identity … />
 *       <cds-button data-detail-action>…</cds-button>
 *       <app-inline-alert data-detail-notice>…</app-inline-alert>
 *       <app-plugin-recommended-prompts data-detail-recommendation … />
 *       <app-plugin-capability-section … />
 *       <app-plugin-metadata data-detail-sidebar … />
 *     </app-plugin-detail-shell>
 *
 * `[data-detail-heading]` replaces the name in the heading; set `labelHeading` with it.
 */
@Component({
  selector: "app-plugin-detail-shell",
  imports: [
    PluginDetailBreadcrumb,
    PluginReadme,
    PluginReadmeWell,
    SettingsSectionHeader,
    TranslatePipe,
  ],
  template: `
    <app-plugin-detail-breadcrumb
      [name]="name()"
      [backHref]="backHref()"
      [backLabel]="backLabel()"
      (back)="back.emit()"
    />
    <div class="plugin-catalog-detail__hero">
      <div class="plugin-catalog-detail__icon" aria-hidden="true">
        <ng-content select="[data-detail-icon]" />
      </div>
      <div class="plugin-catalog-detail__heading">
        <h1 #heading [id]="titleId()" [attr.aria-label]="labelHeading() ? name() : null">
          <ng-content select="[data-detail-heading]">{{ name() }}</ng-content>
        </h1>
        <ng-content select="[data-detail-identity]" />
      </div>
      <div class="plugin-catalog-detail__actions"><ng-content select="[data-detail-action]" /></div>
    </div>
    <div class="plugin-catalog-detail__content">
      <div class="plugin-catalog-detail__main">
        <div class="plugin-catalog-detail__notices">
          <ng-content select="[data-detail-notice]" />
        </div>
        @if (summary()) {
          <p class="plugin-catalog-detail__summary">{{ summary() }}</p>
        }
        <ng-content select="[data-detail-recommendation]" />
        <section class="plugin-catalog-detail__panel"><ng-content /></section>
        @if (readme(); as readme) {
          <section class="plugin-catalog-detail__readme-section">
            <app-settings-section-header [heading]="'pluginsPage.detailTabs.readme' | t" />
            <app-plugin-readme-well><app-plugin-readme [source]="readme" /></app-plugin-readme-well>
          </section>
        }
      </div>
      @if (sidebar()) {
        <aside class="plugin-catalog-detail__sidebar">
          <ng-content select="[data-detail-sidebar]" />
        </aside>
      }
    </div>
  `,
  styleUrl: "./styles/shell.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-catalog-detail plugin-catalog-detail--rail",
    "[class.plugin-catalog-detail--no-sidebar]": "!sidebar()",
    role: "region",
    "[attr.aria-labelledby]": "titleId()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginDetailShell {
  readonly headingId = input.required<string>();
  readonly name = input.required<string>();
  readonly summary = input<string>();
  readonly readme = input<string>();
  readonly backHref = input.required<string>();
  readonly backLabel = input.required<string>();
  /** False without facts: the text takes the whole width. */
  readonly sidebar = input(true, { transform: flag });
  readonly labelHeading = input(false, { transform: flag });
  readonly registerHeading = input<RegisterDetailHeading>();
  readonly back = output();

  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>("heading");
  protected readonly titleId = () => `${this.headingId()}-title`;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const register = this.registerHeading();
      const { nativeElement } = this.heading();
      const release = untracked(() => register?.(nativeElement));
      if (release) {
        onCleanup(release);
      }
    });
  }
}
