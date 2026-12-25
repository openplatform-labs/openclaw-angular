import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { skillState, type SkillStateSource, type SkillVerdict } from "./skill-status";

/**
 * Whether a skill can be used: a dot, with a word where something is wrong. `showLabel` always shows
 * the word. The tooltip and the accessible name add the reasons, so it can get the focus.
 */
@Component({
  selector: "app-skill-state-status",
  imports: [SettingsStatus],
  template: `
    <app-settings-status
      class="skill-row-status"
      role="img"
      tabindex="0"
      [kind]="state().tone"
      [label]="word()"
      [attr.aria-label]="state().tooltip"
      [attr.title]="state().tooltip"
    />
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    app-settings-status:focus-visible {
      border-radius: var(--radius-sm);
      outline: 2px solid var(--ring);
      outline-offset: 2px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillStateStatus {
  readonly skill = input.required<SkillStateSource>();
  readonly verdict = input<SkillVerdict>(null);
  readonly showLabel = input(false, { transform: flag });

  protected readonly state = computed(() => skillState(this.skill(), this.verdict()));
  protected readonly word = computed(() => {
    const { tone, label } = this.state();
    return this.showLabel() || tone === "warn" || tone === "danger" ? label : "";
  });
}
