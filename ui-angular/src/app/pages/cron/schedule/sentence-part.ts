import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  Directive,
  inject,
  input,
  output,
  TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";

type PartContext = { readonly $implicit: () => void };

/** What a part of the sentence opens. The context is the function that closes it again. */
@Directive({ selector: "ng-template[appCronPartBody]" })
export class CronPartBody {
  readonly template = inject<TemplateRef<PartContext>>(TemplateRef);

  static ngTemplateContextGuard(_: CronPartBody, context: unknown): context is PartContext {
    return true;
  }
}

/**
 * A part of the sentence that says when an automation runs, such as "on weekdays". It opens a small
 * panel to change it. On a phone each part is a row with its label.
 */
@Component({
  selector: "app-cron-sentence-part",
  imports: [IconDirective, NgTemplateOutlet, Popover, PopoverBody, PopoverTrigger],
  template: `
    <span class="cron-sentence__label" aria-hidden="true">{{ rowLabel() ?? label() }}</span>
    <button
      type="button"
      class="cron-sentence__part"
      [appPopoverTrigger]="popover"
      [attr.aria-label]="label() + ': ' + text()"
    >
      <span class="cron-sentence__text" [attr.data-test-id]="testId()"
        >{{ text() }}<svg [appIcon]="chevronDown"></svg
      ></span>
    </button>
    <app-popover #popover panelClass="cron-sentence__menu" [label]="label()">
      <ng-template appPopoverBody>
        <ng-container
          [ngTemplateOutlet]="body().template"
          [ngTemplateOutletContext]="{ $implicit: close }"
        />
      </ng-template>
    </app-popover>
  `,
  styleUrl: "./sentence.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "cron-sentence__row" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronSentencePart {
  readonly label = input.required<string>();
  readonly text = input.required<string>();
  /** Replaces the label in front of the row on a phone. */
  readonly rowLabel = input<string>();
  readonly testId = input.required<string>();

  protected readonly chevronDown = chevronDown;
  protected readonly body = contentChild.required(CronPartBody);
  private readonly popover = viewChild.required(Popover);
  protected readonly close = () => {
    this.popover().close();
  };
}

/** One of several choices in the panel of a part. */
@Component({
  selector: "app-cron-choice",
  template: `
    <button
      type="button"
      class="cron-sentence__choice"
      [attr.aria-pressed]="selected()"
      [attr.data-test-id]="testId() ?? null"
      (click)="choose.emit()"
    >
      {{ label() }}
    </button>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronChoice {
  readonly label = input.required<string>();
  readonly selected = input(false, { transform: flag });
  readonly testId = input<string>();
  readonly choose = output();
}
