import type { Signal, TemplateRef } from "@angular/core";
import type { WizardStep } from "@ui/api/types.ts";

export type { WizardStep };
export type WizardStepOption = NonNullable<WizardStep["options"]>[number];

/** Where the controls stand: in a page or a chat, or in one of the two setup dialogs. */
export type StepPresentation = "embedded" | "channels" | "model-setup";

/** What the parts of a step read from the `<app-step-controls>` around them. */
export abstract class StepContext {
  abstract readonly step: Signal<WizardStep>;
  abstract readonly value: Signal<unknown>;
  abstract readonly busy: Signal<boolean>;
  abstract readonly inputId: Signal<string>;
  abstract readonly presentation: Signal<StepPresentation>;
  abstract readonly channelSelect: Signal<boolean>;
  abstract readonly answerLabel: Signal<string | undefined>;
  abstract readonly brandId: Signal<string | undefined>;
  abstract readonly providerLabel: Signal<string | undefined>;
  abstract readonly signInIcon: Signal<TemplateRef<unknown> | undefined>;
  abstract readonly leading: Signal<TemplateRef<unknown> | undefined>;
  /** The page to approve, when the address it leads to is the answer. */
  abstract readonly pasteUrl: Signal<string | undefined>;
  abstract readonly invalid: Signal<boolean>;
  /** The error to show here. The owner shows it when this is undefined. */
  abstract readonly error: Signal<string | undefined>;
  /** The id of the error, wherever it is shown. */
  abstract readonly errorId: Signal<string | undefined>;
  /** What a dialog says while it waits for the gateway. */
  abstract readonly busyText: Signal<string | undefined>;
  /** Keeps room for the error and the busy text, so that neither moves the buttons. */
  abstract readonly reservesStatus: Signal<boolean>;
  abstract readonly questionLabel: Signal<string>;

  abstract change(value: unknown): void;
  abstract toggleOption(value: unknown): void;
  abstract submit(value: unknown): void;
}
