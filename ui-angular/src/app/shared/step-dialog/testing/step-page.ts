import { Component, signal } from "@angular/core";
import { vi } from "vitest";
import { type Page, renderPage } from "../../floating/testing/fixture";
import type { StepPresentation, WizardStep } from "../step-context";
import { StepControls } from "../step-controls";

@Component({
  imports: [StepControls],
  template: `
    <button id="before">Before</button>
    <app-step-controls
      inputId="answer"
      [step]="step()"
      [value]="value()"
      [busy]="busy()"
      [presentation]="presentation()"
      [channelSelect]="channelSelect()"
      [validationError]="error()"
      [validationErrorId]="errorId()"
      [confirmAffirmativeLabel]="affirmative()"
      [externalAuthInput]="pastes()"
      [brandId]="brandId()"
      [providerLabel]="provider()"
      [leading]="cancelable() ? cancel : undefined"
      (valueChange)="change($event)"
      (optionToggle)="toggled($event)"
      (answer)="answered($event)"
    />
    <ng-template #cancel><button id="cancel" (click)="cancelled()">Cancel</button></ng-template>
  `,
})
export class StepHost {
  readonly step = signal<WizardStep>({ id: "none", type: "note" });
  readonly value = signal<unknown>(undefined);
  readonly busy = signal(false);
  readonly presentation = signal<StepPresentation>("embedded");
  readonly channelSelect = signal(false);
  readonly error = signal<string | null | undefined>(undefined);
  readonly errorId = signal<string | undefined>(undefined);
  readonly affirmative = signal<string | undefined>(undefined);
  readonly pastes = signal(false);
  readonly brandId = signal<string | undefined>(undefined);
  readonly provider = signal<string | undefined>(undefined);
  readonly cancelable = signal(false);
  readonly change = vi.fn<(value: unknown) => void>((value) => this.value.set(value));
  readonly toggled = vi.fn<(value: unknown) => void>();
  readonly answered = vi.fn<(value: unknown) => void>();
  readonly cancelled = vi.fn();
}

type Inputs = {
  [
    Name in keyof StepHost as StepHost[Name] extends { set(value: never): void } ? Name : never
  ]?: StepHost[Name] extends { set(value: infer Value): void } ? Value : never;
};

/** A page with the controls of one step. `show()` changes what the owner passes in. */
export async function renderStep(step: Omit<WizardStep, "id"> & { id?: string }, inputs?: Inputs) {
  const page: Page<StepHost> = await renderPage(StepHost);
  const show = async ({ ...next }: Inputs) => {
    for (const [name, value] of Object.entries(next)) {
      (page.host[name as keyof Inputs] as { set(value: unknown): void }).set(value);
    }
    await page.settle();
  };
  await show({ step: { id: "step", ...step }, ...inputs });
  const controls = page.get("app-step-controls");
  return {
    ...page,
    show,
    controls,
    find: <T extends HTMLElement>(selector: string) => controls.querySelector<T>(selector),
    all: (selector: string) => [...controls.querySelectorAll<HTMLElement>(selector)],
    /** The Carbon or native button with this text. */
    button(text: string): HTMLElement & { disabled: boolean } {
      const found = [...controls.querySelectorAll<HTMLElement>("cds-button, button")].find(
        (candidate) => candidate.textContent.trim() === text,
      );
      if (!found) throw new Error(`There is no button "${text}".`);
      return found as HTMLElement & { disabled: boolean };
    },
  };
}

export type StepPage = Awaited<ReturnType<typeof renderStep>>;
export const option = (label: string, value: unknown, hint?: string) => ({ label, value, hint });
