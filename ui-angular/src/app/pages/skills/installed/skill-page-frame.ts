import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginDetailBreadcrumb } from "../../plugins/detail/breadcrumb";
import { PluginDetailLoadingHero } from "../../plugins/detail/detail-loading";
import type { SkillsPageModel } from "../state/skills-page-state";

registerEnglishCatalog(registerSkillsBrowserEnglish);

/** The surface around the page of a skill. It has the focus until the page is there. */
export const DETAIL_SURFACE = "skills-detail-surface";

/** For `[registerHeading]`: the focus goes on to the heading, unless it was moved in between. */
export function focusSkillHeading(heading: HTMLHeadingElement): void {
  const { activeElement, body } = heading.ownerDocument;
  if (
    activeElement === body ||
    (activeElement?.classList.contains(DETAIL_SURFACE) && activeElement.contains(heading))
  ) {
    heading.tabIndex = -1;
    heading.focus();
  }
}

/** The page of a skill before its name is known. With `[page]` and `[name]` it has the way back. */
@Component({
  selector: "app-skill-page-loading",
  imports: [PluginDetailBreadcrumb, PluginDetailLoadingHero, TranslatePipe],
  template: `
    @if (page(); as page) {
      <app-plugin-detail-breadcrumb
        [name]="name()"
        [backHref]="page.pages.listHref()"
        [backLabel]="'tabs.skills' | t"
        (back)="page.pages.close()"
      />
    } @else {
      <div class="plugins-settings-breadcrumb skill-page__crumb-reserve" aria-hidden="true"></div>
    }
    <app-plugin-detail-loading-hero />
    <span class="sr-only" role="status">{{ "common.loading" | t }}</span>
  `,
  styleUrls: ["../../plugins/detail/styles/shell.css", "./skill-page.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class:
      "plugin-catalog-detail plugin-catalog-detail--rail plugin-catalog-detail--loading skill-page",
    role: "group",
    "aria-busy": "true",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillPageLoading {
  readonly page = input<SkillsPageModel>();
  readonly name = input("");
}

/** The address names a skill that is not there. The reason goes between the tags. */
@Component({
  selector: "app-skill-page-absent",
  imports: [PluginDetailBreadcrumb, TranslatePipe],
  template: `
    <app-plugin-detail-breadcrumb
      [name]="name()"
      [backHref]="page().pages.listHref()"
      [backLabel]="'tabs.skills' | t"
      (back)="page().pages.close()"
    />
    <div class="skill-page__absent">
      <ng-content
        ><p role="status">{{ "skillsPage.notFound" | t }}</p></ng-content
      >
    </div>
  `,
  styleUrls: ["../../plugins/detail/styles/shell.css", "./skill-page.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-catalog-detail plugin-catalog-detail--rail skill-page" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillPageAbsent {
  readonly page = input.required<SkillsPageModel>();
  readonly name = input.required<string>();
}
