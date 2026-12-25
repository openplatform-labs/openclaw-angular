import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SkillStatusEntry } from "@ui/api/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsSectionHeader } from "../../../shared/settings-kit/settings-section";
import { iconFor } from "../../../shared/ui/icons";
import { MiddleTruncated, splitTail } from "../../../shared/ui/middle-truncated";
import { Switch } from "../../../shared/ui/switch";
import type { SkillsPageModel } from "../state/skills-page-state";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerPluginManagementEnglish);

/** A part of the page of a skill, under its own heading. */
@Component({
  selector: "app-skill-page-section",
  imports: [SettingsSectionHeader],
  template: `<app-settings-section-header [heading]="heading()" /><ng-content />`,
  host: { class: "plugin-catalog-detail__readme-section" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillPageSection {
  readonly heading = input.required<string>();
}

/** Turns an installed skill on and off, with the state as a word. */
@Component({
  selector: "app-skill-enabled-switch",
  imports: [Switch],
  template: `
    <span aria-hidden="true">{{ word() }}</span>
    <app-switch
      [label]="skill().name"
      [checked]="!skill().disabled"
      [saving]="saving()"
      [disabled]="disabled()"
      [accept]="toggle"
    />
  `,
  styles: `
    :host {
      display: inline-flex;
      gap: 10px;
      align-items: center;
      min-height: 32px;
      color: var(--muted);
      font-size: 13px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillEnabledSwitch {
  readonly page = input.required<SkillsPageModel>();
  readonly skill = input.required<SkillStatusEntry>();

  protected readonly word = computed(() =>
    t(this.skill().disabled ? "skillsPage.disabled" : "skillsPage.enabled"),
  );
  protected readonly saving = computed(
    () => this.page().savingSkillKey() === this.skill().skillKey,
  );
  protected readonly disabled = computed(() => {
    const page = this.page();
    return !page.canUpdate() || page.toggleDisabled() || (!this.saving() && page.controlsLocked());
  });
  /** The page shows the change at once by itself, and takes it back when it fails. */
  protected readonly toggle = (checked: boolean): false => {
    void this.page().toggle(this.skill().skillKey, checked);
    return false;
  };
}

export type SkillSecurityTone = "pass" | "warning" | "danger" | "unknown";

const BARS = { pass: 3, warning: 2, danger: 1, unknown: 0 } as const;

/** What the security check says, as an entry of a `<dl>`. */
@Component({
  selector: "div[appSkillSecurityFact]",
  imports: [IconDirective, TranslatePipe],
  template: `
    <dt>{{ "skillsPage.securityCheck" | t }}</dt>
    <dd>
      <span class="plugin-catalog-detail__security-score">
        <span class="plugin-catalog-detail__security-verdict">{{ label() }}</span>
        <span class="plugin-catalog-detail__security-bars" aria-hidden="true">
          @for (bar of [0, 1, 2]; track bar) {
            <span [class.is-filled]="bar < bars()"></span>
          }
        </span>
      </span>
      @if (auditHref(); as href) {
        <a
          class="plugin-metadata__audit-link"
          [href]="href"
          [target]="target"
          [rel]="rel"
          [attr.aria-label]="'skillsPage.fullSecurityReport' | t"
          [attr.title]="'skillsPage.fullSecurityReport' | t"
        >
          <span>{{ "pluginsPage.detailSecurityAuditLink" | t }}</span>
          <svg [appIcon]="external"></svg>
        </a>
      }
      @if (note()) {
        <span class="skill-page__fact-note">{{ note() }}</span>
      }
    </dd>
  `,
  host: {
    "[class]": "'plugin-catalog-detail__security plugin-catalog-detail__security--' + tone()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillSecurityFact {
  readonly label = input.required<string>();
  readonly tone = input.required<SkillSecurityTone>();
  readonly auditHref = input<string | null>();
  readonly note = input<string | null>();

  protected readonly external = iconFor("arrowUpRight");
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
  protected readonly bars = computed(() => BARS[this.tone()]);
}

/** A path or a package that loses its middle first. */
@Component({
  selector: "app-skill-mono-fact",
  imports: [MiddleTruncated],
  template: `<app-middle-truncated [head]="parts().head" [tail]="parts().tail" />`,
  host: { class: "skill-page__mono" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillMonoFact {
  readonly value = input.required<string>();
  /** How many of the last parts to keep, while they are short. */
  readonly segments = input(1);

  protected readonly parts = computed(() => {
    const wide = splitTail(this.value(), this.segments());
    return wide.tail.length > 24 ? splitTail(this.value()) : wide;
  });
}
