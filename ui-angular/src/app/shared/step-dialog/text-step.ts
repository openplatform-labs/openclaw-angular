import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from "@angular/core";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsTextInput } from "../carbon/elements/text-input";
import { SensitiveInput } from "../ui/sensitive-input";
import { PasteSignIn } from "./paste-sign-in";
import { StepActions } from "./step-actions";
import { StepAnswer } from "./step-answer";
import { StepContext } from "./step-context";
import { StepStatus } from "./step-status";

/**
 * One line of text, a secret, or the address at the end of a sign-in.
 *
 * A secret and such an address, which holds a code, are gone from the page as soon as they are
 * sent: the owner's draft is emptied and the field is replaced. A rejected one is typed again.
 */
@Component({
  selector: "app-text-step",
  imports: [
    CdsTextInput,
    PasteSignIn,
    SensitiveInput,
    StepActions,
    StepAnswer,
    StepStatus,
    TranslatePipe,
  ],
  template: `
    <form
      spellcheck="false"
      [attr.aria-busy]="context.busy() ? 'true' : null"
      (submit)="$event.preventDefault()"
      (keydown)="keydown($event)"
      (keyup)="clearCompositionEnd($event)"
      (focusout)="clearCompositionEnd($event)"
      (compositionend)="recordCompositionEnd($event)"
    >
      @if (paste()) {
        <app-paste-sign-in />
      }
      <ng-content />
      @for (field of [submissions()]; track field) {
        @if (secret()) {
          <div class="secret">
            @if (label()) {
              <label [class.strong]="strong()" [for]="context.inputId()">{{ label() }}</label>
            }
            <app-sensitive-input
              size="md"
              [inputId]="context.inputId()"
              [label]="label() ? undefined : context.questionLabel()"
              [placeholder]="context.step().placeholder ?? ''"
              [disabled]="context.busy()"
              [invalid]="context.invalid()"
              [describedBy]="context.errorId()"
              [(revealed)]="revealed"
              [value]="draft()"
              (valueChange)="edit($event)"
            />
            <app-step-status />
          </div>
        } @else {
          <cds-text-input
            data-modal-primary-focus
            size="md"
            [id]="context.inputId()"
            name="wizard-text"
            [autocomplete]="paste() ? 'off' : 'on'"
            [label]="label() || context.questionLabel()"
            [hideLabel]="!label()"
            [placeholder]="context.step().placeholder ?? ''"
            [readonly]="context.busy()"
            [invalid]="context.invalid()"
            [value]="draft()"
            (valueChange)="edit($event)"
          >
            @if (label()) {
              <span slot="label-text" class="label" [class.strong]="strong()">{{ label() }}</span>
            }
            <app-step-status [attr.slot]="context.invalid() ? 'invalid-text' : 'helper-text'" />
          </cds-text-input>
        }
      }
      <app-step-actions>
        <app-step-answer
          [label]="(paste() ? 'modelSetup.wizard.finishSignIn' : 'modelSetup.wizard.submit') | t"
          [disabled]="paste() && !draft().trim()"
          (answer)="submit()"
        />
      </app-step-actions>
    </form>
  `,
  styles: `
    :host {
      display: contents;
    }

    form {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }

    .secret {
      display: grid;
      gap: 6px;
      min-width: 0;
    }

    label,
    .label {
      display: block;
      min-width: 0;
      color: var(--text);
      font-size: var(--control-ui-text-md);
      line-height: 1.5;
      overflow-wrap: anywhere;
      white-space: pre-wrap;

      &.strong {
        color: var(--text-strong);
        font-weight: 620;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextStep {
  protected readonly context = inject(StepContext);

  protected readonly draft = linkedSignal(() => {
    const value = this.context.value();
    return typeof value === "string" ? value : "";
  });
  protected readonly revealed = signal(false);
  /** Another number puts a new, empty field in the place of the old one. */
  protected readonly submissions = signal(0);
  protected readonly secret = computed(() => this.context.step().sensitive === true);
  protected readonly paste = computed(() => this.context.pasteUrl() !== undefined);
  protected readonly strong = computed(() => this.context.presentation() === "channels");
  protected readonly label = computed(() =>
    this.paste()
      ? t("modelSetup.wizard.pasteLabel")
      : formatUiExternalText(this.context.step().message ?? ""),
  );

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;

  protected edit(value: string): void {
    this.draft.set(value);
    this.context.change(value);
  }

  /** Carbon's field and button do not submit a form, so Enter is handled for both kinds of field. */
  protected keydown(event: KeyboardEvent): void {
    const field = event.target instanceof Element && event.target.matches("cds-text-input, input");
    if (event.key !== "Enter" || !field) return;
    event.preventDefault();
    if (!isComposingKeyboardEvent(event)) this.submit();
  }

  protected submit(): void {
    const value = this.draft();
    if (this.context.busy() || (this.paste() && !value.trim())) return;
    if (this.secret() || this.paste()) {
      this.revealed.set(false);
      this.submissions.update((count) => count + 1);
      this.edit("");
    }
    this.context.submit(value);
  }
}
