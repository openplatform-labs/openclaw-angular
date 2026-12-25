import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerPluginManagementEnglish);

const VERBS = { Account: ["connect", "signOut"], Credential: ["configure", "edit"] } as const;

/** Whether an account or key is ready, and the button that changes it. */
@Component({
  selector: "app-plugin-connection-action",
  imports: [Button, IconDirective, TranslatePipe],
  template: `
    @if (ready()) {
      <span class="plugin-connection-status" role="status">
        <svg [appIcon]="check"></svg>
        {{
          (kind() === "Account" ? "pluginsPage.auth.connected" : "pluginsPage.auth.configured") | t
        }}
      </span>
    }
    <button
      appButton
      type="button"
      kind="tertiary"
      [attr.aria-label]="'pluginsPage.auth.' + verb() + kind() | t: { name: name() }"
      [disabled]="disabled()"
      (click)="run.emit()"
    >
      {{ "pluginsPage.auth." + verb() | t }}
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      align-items: center;
      justify-content: flex-end;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginConnectionAction {
  readonly kind = input.required<keyof typeof VERBS>();
  readonly name = input.required<string>();
  readonly ready = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly run = output();

  protected readonly check = iconFor("check");
  protected readonly verb = computed(() => VERBS[this.kind()][this.ready() ? 1 : 0]);
}
