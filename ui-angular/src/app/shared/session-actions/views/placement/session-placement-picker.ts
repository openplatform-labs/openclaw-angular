import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerSessionPlacementEnglish } from "@ui/i18n/locales/en-session-placement.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type { SessionPlacementChoice } from "../../../../pages/sessions/state/operations/placement-choice";
import { CdsButton } from "../../../carbon/elements/button";
import { IconDirective } from "../../../carbon/icon.directive";
import { DialogHeader } from "../../../dialogs/dialog-header";
import { ModalActions } from "../../../dialogs/modal-actions";
import { ScrollStateDirective } from "../../../ui/scroll-state";
import { CloudProfileIcon } from "../cloud-profile-icon";
import { PlacementGroup } from "./placement-group";

registerEnglishCatalog(registerSessionOrganizationEnglish);
registerEnglishCatalog(registerSessionPlacementEnglish);

/**
 * Where a session should run. `SessionPlacementDialog` puts it into a dialog; with `inline` it
 * fills a page that has a title and a way back of its own.
 */
@Component({
  selector: "openclaw-session-placement-picker",
  imports: [
    CdsButton,
    CloudProfileIcon,
    DialogHeader,
    IconDirective,
    ModalActions,
    PlacementGroup,
    ScrollStateDirective,
    TranslatePipe,
  ],
  template: `
    @let model = choice();
    @if (!inline()) {
      <openclaw-dialog-header [title]="model.title()" (closeRequest)="model.cancel()" />
    }
    <div class="session-move__scroll" appScrollState (keydown)="navigate($event)">
      <div class="session-move__body">
        @if (model.source(); as source) {
          <div class="session-move__from">
            <span>{{ "sessionsView.moveFrom" | t }}</span>
            <span class="session-move__origin">
              @if (source.kind === "profile") {
                <app-cloud-profile-icon [profile]="sourceProfile()" [size]="18" />
              } @else {
                <svg [appIcon]="source.kind === 'device' ? icons.monitor : icons.server"></svg>
              }
              <span [title]="source.label">{{ source.label }}</span>
            </span>
          </div>
        }
        <p class="session-move__description">{{ model.description() }}</p>
        <div role="radiogroup" [attr.aria-label]="model.title()">
          @switch (model.status()) {
            @case ("loading") {
              <div class="session-move__status" role="status">{{ "common.loading" | t }}</div>
            }
            @case ("failed") {
              <div class="session-move__status" role="alert">
                <p>{{ model.error() }}</p>
                <cds-button kind="tertiary" size="sm" (click)="model.retry()">{{
                  "common.retry" | t
                }}</cds-button>
              </div>
            }
            @default {
              <app-placement-group [choice]="model" [group]="model.devices" />
              <app-placement-group [choice]="model" [group]="model.servers" />
            }
          }
        </div>
        <p
          class="session-move__notice"
          [class.session-move__notice--warning]="model.notice().warning"
          [attr.role]="model.notice().warning ? 'alert' : null"
        >
          {{ model.notice().text }}
        </p>
      </div>
    </div>
    <openclaw-modal-actions class="session-move__actions">
      <cds-button kind="secondary" size="md" (click)="model.cancel()">{{
        "common.cancel" | t
      }}</cds-button>
      <cds-button size="md" [disabled]="!model.canSubmit()" (click)="model.submit()">{{
        model.submitLabel()
      }}</cds-button>
    </openclaw-modal-actions>
  `,
  styleUrl: "./session-placement-picker.css",
  // The groups and settings are components of their own that share these styles.
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-move", "[class.session-move--inline]": "inline()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPlacementPicker {
  readonly choice = input.required<SessionPlacementChoice>();
  readonly inline = input(false, { transform: booleanAttribute });

  protected readonly icons = iconData;
  protected readonly sourceProfile = computed(() => {
    const providerId = this.choice().source()?.providerId;
    return providerId ? { providerId } : undefined;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The arrow keys go through both groups as one. */
  protected navigate(event: KeyboardEvent): void {
    const radios = [...this.host.querySelectorAll<HTMLButtonElement>('button[role="radio"]')];
    const target = nextRadio(
      event,
      radios.filter((radio) => !radio.disabled && !radio.closest("[inert]")),
    );
    const key = target?.dataset["value"];
    if (target && key !== undefined) {
      event.preventDefault();
      this.choice().selectAdjacent(key);
      target.focus();
    }
  }
}
