import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { linkCodePageUrl } from "@ui/lib/openclaw-id/link.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { Button } from "../../../../shared/ui/button";
import { OpenClawIdErrorMessage } from "../../account/dialogs/error-message";
import { InputAttributes } from "../../people/input-attributes";
import { AddressMessage } from "./address-message";
import type { MakeReachableState } from "./make-reachable.state";
import { MotionSlot } from "./setup-motion";

/** Asks for the name of the Claw, and for a link code when the account did not provide one. */
@Component({
  selector: "app-claw-name-step",
  imports: [
    AddressMessage,
    Button,
    CdsTextInput,
    InputAttributes,
    MotionSlot,
    OpenClawIdErrorMessage,
    TranslatePipe,
  ],
  template: `
    @let state = setup();
    @if (!state.codeFromAccount()) {
      <div class="code">
        <cds-text-input
          id="openclaw-id-link-code"
          autocomplete="off"
          [appInputAttributes]="plain"
          [label]="'openclawId.enrollmentCode' | t"
          [value]="state.code()"
          [disabled]="state.preparing()"
          [invalid]="state.codeError() !== null"
          (valueChange)="state.enterCode($event)"
          (change)="state.checkName()"
        >
          <span
            id="openclaw-id-code-status"
            role="status"
            appMotionSlot
            [attr.slot]="state.codeError() ? 'invalid-text' : 'helper-text'"
          >
            @if (state.codeError(); as error) {
              <app-openclaw-id-error [error]="error" />
            } @else {
              <span>{{ "openclawId.enrollmentCodeHint" | t }}</span>
            }
          </span>
        </cds-text-input>
        <a
          appButton
          kind="tertiary"
          size="md"
          target="_blank"
          rel="noopener noreferrer"
          [href]="linkCodePage()"
          >{{ "openclawId.getLinkCode" | t }}</a
        >
      </div>
    }
    <cds-text-input
      id="openclaw-id-claw-name"
      autocomplete="off"
      [appInputAttributes]="plain"
      [label]="'openclawId.clawName' | t"
      [maxCount]="57"
      [value]="state.name()"
      [disabled]="state.preparing()"
      [invalid]="nameInvalid()"
      (valueChange)="state.enterName($event)"
      (change)="state.checkName()"
      (keydown.enter)="state.prepare()"
    >
      <span
        id="openclaw-id-name-status"
        role="status"
        appMotionSlot
        [attr.slot]="nameInvalid() ? 'invalid-text' : 'helper-text'"
      >
        @if (state.nameError(); as error) {
          <app-openclaw-id-error [error]="error" />
        } @else if (state.check(); as check) {
          @if (check.available) {
            <app-address-message
              [message]="'openclawId.nameAvailable' | t: { host: check.hostname }"
              [hostname]="check.hostname"
            />
          } @else {
            <span>{{ "openclawId.nameTaken" | t: { host: check.hostname } }}</span>
          }
        } @else {
          <span>{{ "openclawId.clawNameHint" | t }}</span>
        }
      </span>
    </cds-text-input>
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }

    .code {
      display: flex;
      gap: 8px;
      align-items: start;

      > cds-text-input {
        flex: 1;
        min-width: 0;
      }

      /* Beside the field, below its label. */
      > a {
        flex: none;
        margin-block-start: 24px;
      }
    }

    [role="status"] {
      display: block;
      min-height: 18px;
      overflow-wrap: anywhere;
      text-wrap: pretty;
    }

    .is-in > * {
      animation: message-in 200ms ease both;
    }

    @keyframes message-in {
      from {
        opacity: 0;
        translate: 0 4px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .is-in > * {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClawNameStep {
  readonly setup = input.required<MakeReachableState>();

  protected readonly plain = { autocapitalize: "none", spellcheck: "false" };
  protected readonly linkCodePage = computed(() =>
    linkCodePageUrl(this.setup().options.loaderDomain),
  );
  protected readonly nameInvalid = computed(
    () => this.setup().nameError() !== null || this.setup().check()?.available === false,
  );
}
