import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { createPlaceControls } from "../places/place-controls";
import { CheckoutChip } from "./checkout-chip";
import { ProjectChip } from "./project-chip";
import { RequiredSessionPlacement } from "./required-placement";
import { NewSessionTerminalHostChip } from "./terminal-host-chip";
import { WhereChip } from "./where-chip";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/**
 * The environment, the project and the checkout of a session that does not exist yet.
 *
 *     <app-new-session-place-controls [params]="view.placeOptions()" />
 */
@Component({
  selector: "app-new-session-place-controls",
  imports: [
    CheckoutChip,
    IconDirective,
    NewSessionTerminalHostChip,
    ProjectChip,
    RequiredSessionPlacement,
    TranslatePipe,
    WhereChip,
  ],
  template: `
    @let view = this.view();
    @if (view.required; as required) {
      <app-required-session-placement [placement]="required" />
    } @else {
      @if (view.nativeTerminal) {
        <app-new-session-terminal-host-chip [params]="params()" />
      } @else {
        <app-where-chip [params]="params()" [state]="view.where" />
      }
      <div #workspace class="new-session-page__workspace">
        @if (view.hosted) {
          <span
            class="new-session-page__select new-session-page__hosted-workspace"
            [attr.title]="'newSession.hostedHint' | t"
            >{{ "newSession.hostedWorkspace" | t }}</span
          >
        } @else {
          <app-project-chip
            [params]="params()"
            [state]="view.project"
            [labelPending]="view.projectPending"
            [nativeTerminal]="view.nativeTerminal"
            [focus]="params().place.browser.projectFocus"
          />
        }
        @if (view.checkout === "loading") {
          <span class="new-session-page__select new-session-page__checkout-loading">
            <span
              class="new-session-page__trigger new-session-page__checkout-skeleton"
              role="status"
              [attr.aria-label]="'common.loading' | t"
            >
              <span class="new-session-page__target-icon" aria-hidden="true">
                <svg [appIcon]="branch"></svg>
              </span>
              <span class="new-session-page__skeleton-bar" aria-hidden="true"></span>
            </span>
          </span>
        } @else if (view.checkout === "shown") {
          <app-checkout-chip [params]="params()" [folderLabel]="view.project.label" />
        }
      </div>
    }
  `,
  styleUrls: ["./styles/trigger.css", "./styles/skeleton.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionPlaceControls {
  readonly params = input.required<NewSessionPlaceControlsOptions>();

  protected readonly branch = iconFor("gitBranch");
  protected readonly view = createPlaceControls(this.params);
  private readonly required = viewChild(RequiredSessionPlacement);
  private readonly terminalHost = viewChild(NewSessionTerminalHostChip);
  private readonly where = viewChild(WhereChip);
  private readonly workspace = viewChild<ElementRef<HTMLElement>>("workspace");

  /** What is on screen, so that nothing covers it. */
  elements(): readonly HTMLElement[] {
    return [
      this.required()?.element,
      ...(this.terminalHost()?.elements() ?? []),
      ...(this.where()?.elements() ?? []),
      this.workspace()?.nativeElement,
    ].filter((element): element is HTMLElement => element?.isConnected === true);
  }
}
