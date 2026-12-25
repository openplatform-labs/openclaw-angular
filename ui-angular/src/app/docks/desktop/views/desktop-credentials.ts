import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { retainContentFocus } from "./retain-content-focus";

/**
 * The account or the password that the machine asks for. The panel reads the form when it is
 * submitted, so the password never gets into the state of a component.
 */
@Component({
  selector: "app-desktop-credentials",
  imports: [Button, IconButton, IconDirective, TranslatePipe],
  template: `
    @let view = panel.view();
    @let form = view.content.credentials;
    @if (shown.mobile()) {
      <div class="desktop-toolbar desktop-credentials-rail">
        @if (form.onBack; as back) {
          <button
            appIconButton
            [icon]="icons.chevronLeft"
            [label]="'desktop.back' | t"
            [tooltip]="false"
            (click)="retainFocus($event); back()"
          ></button>
        }
        <span [title]="view.machine?.name ?? ''">{{ view.machine?.name }}</span>
      </div>
    }
    <div class="desktop-status">
      <form class="desktop-credentials" (submit)="submit($event)">
        @if (shown.desktop()) {
          <svg class="desktop-credentials__icon" [appIcon]="icons.lock"></svg>
          <strong class="desktop-credentials__title">{{ "desktop.credentialsTitle" | t }}</strong>
        }
        <div>
          {{ (form.ardAccount ? "desktop.accountPrompt" : "desktop.passwordPrompt") | t }}
        </div>
        @if (form.ardAccount) {
          <label class="desktop-credentials__label">
            {{ "desktop.usernameLabel" | t }}
            <input
              class="desktop-credentials__input"
              name="username"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              required
              [value]="form.username"
            />
          </label>
        }
        <label class="desktop-credentials__label">
          {{ (form.ardAccount ? "desktop.accountPasswordLabel" : "desktop.passwordLabel") | t }}
          <input
            class="desktop-credentials__input"
            name="password"
            type="password"
            autocomplete="off"
            required
          />
        </label>
        <button appButton type="submit" size="md" class="desktop-button desktop-button--primary">
          {{ "desktop.connect" | t }}
        </button>
      </form>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopCredentials {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly icons = DESKTOP_ICONS;

  protected readonly retainFocus = retainContentFocus;

  protected submit(event: SubmitEvent): void {
    retainContentFocus(event);
    this.panel.view().content.credentials.onSubmit(event);
  }
}
