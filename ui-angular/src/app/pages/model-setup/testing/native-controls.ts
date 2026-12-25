import { booleanAttribute, Component, input, model, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";

import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { ChoiceStep } from "../../../shared/step-dialog/choice-step";
import { StepAnswer } from "../../../shared/step-dialog/step-answer";
import { StepControls } from "../../../shared/step-dialog/step-controls";
import { StepProgress } from "../../../shared/step-dialog/step-progress";
import { TextStep } from "../../../shared/step-dialog/text-step";
import { WizardDialog } from "../../../shared/step-dialog/wizard-dialog";
import { CandidateSection } from "../view/candidate-section";
import { ConfiguredSection } from "../view/configured-section";
import { DiscoveryContent } from "../view/discovery-content";
import { ManualSection } from "../view/manual-section";
import { SetupNotices } from "../view/setup-notices";
import { SetupOptionRow } from "../view/setup-option-row";
import { SuccessDialog } from "../view/success-dialog";
import { UtilitySection } from "../view/utility-section";
import { disposePages } from "./solid-page";
import { disposeViews } from "./view-support";

/**
 * Test support only: the buttons and the text field of Carbon with the markup of the original UI,
 * whose tests look for native controls. setup-controls.spec.ts tests the page with Carbon's own.
 */
@Component({
  selector: "cds-button",
  template: `<button
    type="button"
    class="btn"
    [class.primary]="kind() === 'primary'"
    [disabled]="disabled()"
  >
    <ng-content />
  </button>`,
})
class NativeButton {
  readonly kind = input("primary");
  readonly size = input("");
  readonly disabled = input(false, { transform: booleanAttribute });
}

/** Read-only while the wizard waits, as Carbon's. The original disables it, and its tests ask for that. */
@Component({
  selector: "cds-text-input",
  template: `<input
      #field
      [id]="id()"
      [value]="value()"
      [disabled]="readonly()"
      [attr.aria-label]="label()"
      (input)="value.set(field.value)"
    /><ng-content />`,
  host: { "[attr.id]": "null" },
})
class NativeTextInput {
  readonly id = input.required<string>();
  readonly value = model("");
  readonly label = input("");
  readonly hideLabel = input(false);
  readonly placeholder = input("");
  readonly autocomplete = input("");
  readonly size = input("");
  readonly readonly = input(false);
  readonly invalid = input(false);
}

const BUTTON_OWNERS = [
  CandidateSection,
  ChoiceStep,
  ConfiguredSection,
  DiscoveryContent,
  ManualSection,
  SetupNotices,
  SetupOptionRow,
  StepAnswer,
  StepControls,
  SuccessDialog,
  UtilitySection,
  WizardDialog,
];

/** Our form answers on Enter in its field, because Carbon's field submits nothing. */
function answerOnSubmit(event: Event): void {
  (event.target as HTMLElement)
    .querySelector("input")
    ?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
}

/** Call it once at the top of a spec. */
export function prepareSetupDom(): void {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
  installDialogPolyfill();
  document.addEventListener("submit", answerOnSubmit);
}

/** Call it in `beforeEach`. */
export async function useNativeControls(): Promise<void> {
  for (const owner of BUTTON_OWNERS) {
    replace(owner, CdsButton, NativeButton);
  }
  replace(TextStep, CdsTextInput, NativeTextInput);
  TestBed.overrideComponent(StepProgress, {
    set: { host: { role: "status", "aria-busy": "true", class: "wizard-step__progress" } },
  });
  // The steps of the wizard are loaded when they are shown.
  await TestBed.compileComponents();
}

/** The stand-ins are children of Carbon's elements, which show them only when they have rendered. */
export function carbonRendered(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/** Call it in `afterEach`. */
export function disposeSetup(): void {
  disposePages();
  disposeViews();
}

function replace(owner: Type<unknown>, control: Type<unknown>, stand: Type<unknown>): void {
  TestBed.overrideComponent(owner, {
    remove: { imports: [control], styleUrls: [] },
    add: { imports: [stand] },
  });
}
