import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  inject,
  input,
  output,
  signal,
  type TemplateRef,
  untracked,
} from "@angular/core";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";
import { ModalDialog } from "../dialogs/modal-dialog";
import { BrowserSignIn } from "./browser-sign-in";
import { ChoiceStep } from "./choice-step";
import { EmbeddedSignIn } from "./embedded-sign-in";
import { MultipleChoiceStep } from "./multiple-choice-step";
import { StepActions } from "./step-actions";
import { StepAnswer } from "./step-answer";
import { StepContext, type StepPresentation, type WizardStep } from "./step-context";
import { StepMessage } from "./step-message";
import { StepProgress } from "./step-progress";
import { StepStatus } from "./step-status";
import { TextStep } from "./text-step";

export type { StepPresentation, WizardStep };

registerEnglishCatalog(registerModelSetupEnglish);

/**
 * The controls for one step of a sign-in or setup that the gateway runs:
 *
 *     <app-step-controls [step]="step()" [value]="draft()" [busy]="sending()" inputId="setup-answer"
 *       (valueChange)="draft.set($event)" (answer)="send($event)" />
 *
 * `value` is the owner's draft and has to follow `valueChange`. A secret is emptied in it just
 * before `answer` brings the value, which the owner must pass on without keeping it.
 */
@Component({
  selector: "app-step-controls",
  imports: [
    BrowserSignIn,
    CdsButton,
    ChoiceStep,
    EmbeddedSignIn,
    MultipleChoiceStep,
    NgTemplateOutlet,
    StepActions,
    StepAnswer,
    StepMessage,
    StepProgress,
    StepStatus,
    TextStep,
    TranslatePipe,
  ],
  templateUrl: "./step-controls.html",
  styles: `
    :host {
      display: flex;
      flex: 1 0 auto;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
  `,
  providers: [{ provide: StepContext, useExisting: forwardRef(() => StepControls) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepControls extends StepContext {
  readonly step = input.required<WizardStep>();
  readonly value = input.required<unknown>();
  readonly busy = input(false, { transform: flag });
  /** The id of the text field. */
  readonly inputId = input.required<string>();
  readonly presentation = input<StepPresentation>("embedded");
  /** The options are channels, so they are shown with their pictures. */
  readonly channelSelect = input(false, { transform: flag });
  /** An error to show with the control. `null` keeps room for one, also outside of a dialog. */
  readonly validationError = input<string | null>();
  /** The id of an error that the owner shows. */
  readonly validationErrorId = input<string>();
  /** In place of "Submit" or "Continue". */
  readonly answerLabel = input<string>();
  /** In place of "Yes". */
  readonly confirmAffirmativeLabel = input<string>();
  /** What a dialog shows while `busy`. By default "Working…". */
  readonly busyLabel = input<string>();
  /** The answer is the address of the page that the sign-in ends on. */
  readonly externalAuthInput = input(false, { transform: flag });
  readonly brandId = input<string>();
  readonly providerLabel = input<string>();
  /** In place of the provider's own icon. */
  readonly signInIcon = input<TemplateRef<unknown>>();
  /** Buttons of the owner before the others, such as "Cancel". */
  readonly leading = input<TemplateRef<unknown>>();

  /** The whole new draft. */
  readonly valueChange = output<unknown>();
  /** The option of a multiple choice that was switched, for an owner that keeps a set. */
  readonly optionToggle = output<unknown>();
  readonly answer = output<unknown>();

  readonly pasteUrl = computed(() =>
    this.externalAuthInput() ? this.step().externalUrl : undefined,
  );
  readonly error = computed(() => this.validationError() || undefined);
  readonly errorId = computed(
    () => this.validationErrorId() ?? (this.error() ? `${this.inputId()}-error` : undefined),
  );
  readonly invalid = computed(() => this.errorId() !== undefined);
  readonly busyText = computed(() =>
    this.presentation() === "embedded"
      ? this.busyLabel()
      : (this.busyLabel() ?? t("modelSetup.wizard.working")),
  );
  readonly reservesStatus = computed(
    () => this.presentation() !== "embedded" || this.validationError() !== undefined,
  );
  readonly questionLabel = computed(
    () => this.step().message || this.step().title || t("chat.questions.answer"),
  );

  protected readonly browser = computed(
    () => this.step().externalUrl !== undefined || this.step().deviceCode !== undefined,
  );
  /** The kind of controls. The gateway goes on by itself in a "progress". */
  protected readonly control = computed(() => {
    const { type, executor } = this.step();
    if (type === "progress") return executor === "gateway" ? "progress" : "continue";
    if (type === "note") return this.busy() && this.browser() ? "progress" : "continue";
    return type === "action" ? "continue" : type;
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dialog = inject(ModalDialog, { optional: true });
  private readonly answers = signal(0);
  private focusedStep: string | undefined;
  /** An answer disables or replaces the control that has the focus. */
  private focusLost = false;

  constructor() {
    super();
    afterRenderEffect(() => {
      this.control();
      this.validationError();
      this.answers();
      const { id } = this.step();
      const busy = this.busy();
      // These have no input for the attribute by which a dialog finds what gets the focus.
      this.host
        .querySelector(".picker-select__trigger, app-sensitive-input input")
        ?.setAttribute("data-modal-primary-focus", "");
      // While it is busy only a new step, such as a page to open, has something to do.
      if (!busy || id !== this.focusedStep) {
        this.focusedStep = id;
        untracked(() => void this.focus());
      }
    });
  }

  change(value: unknown): void {
    this.valueChange.emit(value);
  }

  toggleOption(value: unknown): void {
    this.optionToggle.emit(value);
  }

  submit(value: unknown): void {
    this.focusLost = this.host.contains(document.activeElement);
    this.answers.update((count) => count + 1);
    this.answer.emit(value);
  }

  private async focus(): Promise<void> {
    if (this.dialog) {
      this.dialog.focusContent();
    } else if (this.focusLost) {
      const target = this.host.querySelector<HTMLElement & { updateComplete?: Promise<unknown> }>(
        "[data-modal-primary-focus]",
      );
      await target?.updateComplete;
      if (document.activeElement === document.body) target?.focus({ preventScroll: true });
      this.focusLost = document.activeElement === document.body;
    }
  }
}
