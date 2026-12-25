import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import type { SkillLibraryEntry } from "@openclaw/gateway-protocol";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";

/** The ids of a library skill, for a report or a command. */
@Component({
  selector: "app-skill-library-details",
  imports: [SettingsDisclosure, TranslatePipe],
  template: `
    <app-settings-disclosure info kind="quiet" [label]="'skillLibrary.technicalDetails' | t">
      <dl>
        <dt>{{ "skillLibrary.skillId" | t }}</dt>
        <dd>{{ entry().skillId }}</dd>
        <dt>{{ "skillLibrary.revision" | t }}</dt>
        <dd>{{ entry().revision }}</dd>
        <dt>{{ "skillLibrary.command" | t }}</dt>
        <dd>{{ entry().name }}</dd>
      </dl>
    </app-settings-disclosure>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "skill-library-dialog__details" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillLibraryDetails {
  readonly entry = input.required<SkillLibraryEntry>();
}
