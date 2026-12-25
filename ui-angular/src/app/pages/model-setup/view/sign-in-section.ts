import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { ModelSetupModel } from "../state/model-setup-owner";
import { SetupOptionRow } from "./setup-option-row";

/** The accounts and installations that end in a verified model. The rare ones are folded away. */
@Component({
  selector: "app-sign-in-section",
  imports: [SettingsDisclosure, SettingsSection, SetupOptionRow, TranslatePipe],
  template: `
    @if (options().length > 0) {
      <app-settings-section
        [heading]="'modelSetup.signIn.title' | t"
        [description]="'modelSetup.signIn.description' | t"
      >
        @for (option of featured(); track option.id) {
          <app-setup-option-row [option]="option" [view]="view()" />
        }
        @if (more().length > 0) {
          <app-settings-disclosure
            data-section-footer
            class="model-setup__more"
            [label]="'modelSetup.signIn.more' | t"
            [open]="view().moreSignInOpen"
            (openChange)="view().onMoreSignInToggle($event)"
          >
            @for (option of more(); track option.id) {
              <app-setup-option-row [option]="option" [view]="view()" />
            }
          </app-settings-disclosure>
        }
      </app-settings-section>
    }
  `,
  styles: `
    :host {
      display: block;

      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInSection {
  readonly view = input.required<ModelSetupModel>();
  readonly result = input.required<SystemAgentSetupDetectResult>();

  protected readonly options = computed(() => {
    const { credentialChoices } = this.view();
    return (this.result().authOptions ?? [])
      .filter((option) => !credentialChoices.includes(option.id))
      .toSorted((a, b) => a.label.localeCompare(b.label));
  });
  protected readonly featured = computed(() =>
    this.options().filter(
      ({ featured, kind }) => featured || kind === "install" || kind === "custom",
    ),
  );
  protected readonly more = computed(() =>
    this.options().filter((option) => !this.featured().includes(option)),
  );
}
