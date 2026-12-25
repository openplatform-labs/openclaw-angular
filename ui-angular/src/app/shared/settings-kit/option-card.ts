import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import { nextRadio } from "@ui/components/solid/radio-navigation.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";

export interface OptionCardOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly recommended?: boolean;
}

/**
 * A question with up to four answers. A click answers at once; the arrow keys only move, and Enter
 * or Space answers. The recommended answer is chosen and focused when a question appears, unless the
 * person is busy elsewhere on the page.
 *
 *     <app-option-card [question]="…" [options]="…" (choose)="answer($event)" (skip)="skip()" />
 */
@Component({
  selector: "app-option-card",
  imports: [CdsButton, TranslatePipe],
  template: `
    @if (header()) {
      <div class="chip">{{ header() }}</div>
    }
    <div class="question">{{ question() }}</div>
    <div class="choices" role="radiogroup" [attr.aria-label]="question()" (keydown)="move($event)">
      @for (option of shown(); track option.value; let index = $index) {
        <button
          type="button"
          role="radio"
          [disabled]="disabled()"
          [tabindex]="index === reachable() ? 0 : -1"
          [attr.aria-checked]="option.value === selected()"
          [attr.data-option-value]="option.value"
          (click)="answer(option.value)"
        >
          <span class="mark" aria-hidden="true"></span>
          <span class="copy">
            <strong>{{ option.label }}</strong>
            @if (option.description) {
              <span class="description">{{ option.description }}</span>
            }
          </span>
          @if (index === recommended()) {
            <span class="recommended">{{ "optionCard.recommended" | t }}</span>
          }
        </button>
      }
    </div>
    <cds-button class="skip" size="sm" kind="ghost" [disabled]="disabled()" (click)="pass()">{{
      "optionCard.skip" | t
    }}</cds-button>
  `,
  host: { role: "group", "[attr.aria-label]": "question()" },
  styleUrl: "./styles/option-card.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OptionCard {
  readonly header = input<string>();
  readonly question = input.required<string>();
  readonly options = input.required<readonly OptionCardOption[]>();
  readonly disabled = input(false, { transform: flag });
  readonly choose = output<string>();
  readonly skip = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly shown = computed(() => this.options().slice(0, 4));
  protected readonly recommended = computed(() =>
    this.shown().findIndex((option) => option.recommended),
  );
  /** Changes only with what is asked, not with a description. */
  private readonly request = computed(
    () => ({
      key: JSON.stringify([
        this.header() ?? "",
        this.question(),
        this.options().map(({ value, label, recommended }) => [value, label, recommended === true]),
      ]),
      recommended: this.shown()[this.recommended()]?.value ?? "",
    }),
    { equal: (previous, next) => previous.key === next.key },
  );
  protected readonly selected = linkedSignal(() => this.request().recommended);
  protected readonly reachable = computed(() =>
    Math.max(
      0,
      this.shown().findIndex((option) => option.value === this.selected()),
    ),
  );

  constructor() {
    let asked = "";
    let waiting = false;
    afterRenderEffect(() => {
      const { key, recommended } = this.request();
      if (key !== asked) {
        asked = key;
        waiting = recommended !== "";
      }
      if (!waiting || this.disabled()) return;
      waiting = false;
      const { activeElement, body } = this.host.ownerDocument;
      if (activeElement && activeElement !== body && !this.host.contains(activeElement)) return;
      this.choices()
        .find((choice) => choice.dataset["optionValue"] === this.selected())
        ?.focus({ preventScroll: true });
    });
  }

  protected answer(value: string): void {
    this.selected.set(value);
    this.choose.emit(value);
  }

  protected pass(): void {
    if (!this.disabled()) this.skip.emit();
  }

  protected move(event: KeyboardEvent): void {
    const next = this.disabled() ? undefined : nextRadio(event, this.choices());
    if (!next) return;
    event.preventDefault();
    this.selected.set(next.dataset["optionValue"] ?? "");
    next.focus();
  }

  private choices(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>('[role="radio"]')];
  }
}
