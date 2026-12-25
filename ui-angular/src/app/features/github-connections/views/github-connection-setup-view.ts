import {
  ChangeDetectionStrategy,
  Component,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSecretInput } from "../../../shared/settings-kit/settings-secret-input";
import { SettingsStatus, SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SignInLink } from "../../../shared/step-dialog/sign-in-link";
import { CopyButton } from "../../../shared/ui/copy-button";
import { ErrorDetails } from "../../../shared/ui/error-details";
import type { GitHubConnectionSetup } from "../github-connection-setup";

/**
 * The rows that connect one GitHub account: sign-in with a one-time code, or a token. The state,
 * the drafts and the secret stay in `createGitHubConnectionSetup`.
 */
@Component({
  selector: "app-github-connection-setup",
  imports: [
    CdsButton,
    CdsTextInput,
    CopyButton,
    ErrorDetails,
    SettingsRow,
    SettingsSecretInput,
    SettingsStatus,
    SettingsValue,
    SignInLink,
    TranslatePipe,
  ],
  templateUrl: "./github-connection-setup-view.html",
  styleUrl: "./github-connections.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubConnectionSetupView {
  readonly setup =
    input.required<
      Pick<
        GitHubConnectionSetup,
        | "authorization"
        | "tokenForm"
        | "setDraft"
        | "toggleTokenVisibility"
        | "cancelToken"
        | "save"
      >
    >();

  protected reveal(visible: boolean): void {
    if (visible !== untracked(this.setup().tokenForm)?.tokenVisible) {
      this.setup().toggleTokenVisibility();
    }
  }
}
