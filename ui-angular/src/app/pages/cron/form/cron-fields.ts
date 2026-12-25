import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { ChannelPicker, type ChannelPickerOption } from "../../../shared/select/channel-picker";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import {
  type CronFieldKey,
  type CronFormState,
  type CronProps,
  isFormDisabled,
} from "../cron-props";
import { errorIdForField, inputIdForField } from "./form-fields";

type FieldOf<Value> = {
  [Field in keyof CronFormState]-?: CronFormState[Field] extends Value ? Field : never;
}[keyof CronFormState];

export type CronStringField = FieldOf<string>;
export type CronBooleanField = FieldOf<boolean>;

/**
 * A row of the form: the label, which focuses the control with the id `controlId`, what helps to
 * fill it in, and the control itself. An error takes the place of the help.
 */
@Component({
  selector: "app-cron-field-row",
  imports: [SettingsRow, TranslatePipe],
  template: `
    <app-settings-row
      [stacked]="stacked()"
      [class.cron-field-row--checked]="errorId() !== undefined"
      [class.cron-field-row--bare]="bare()"
    >
      <label data-row-label [attr.for]="controlId() ?? null"
        >{{ label() }}
        @if (required()) {
          <span class="cron-required-marker" aria-hidden="true">*</span>
          <span class="sr-only">{{ "cron.form.requiredSr" | t }}</span>
        }
      </label>
      <span data-row-description [class.sr-only]="quietHelp() && !error()">
        @if (error(); as error) {
          <span class="cron-help cron-error" role="alert" [id]="errorId()">{{ error | t }}</span>
        } @else {
          {{ help() }}
        }
      </span>
      <div class="cron-control" [class.cron-control--wide]="wide()"><ng-content /></div>
    </app-settings-row>
  `,
  styleUrl: "./cron-fields.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronFieldRow {
  readonly label = input.required<string>();
  readonly controlId = input<string>();
  readonly required = input(false, { transform: flag });
  readonly help = input<string | null>();
  /** The help is only spoken. */
  readonly quietHelp = input(false, { transform: flag });
  /** A translation key. */
  readonly error = input<string>();
  /** Set for every field that can have an error: the row is then high enough for it. */
  readonly errorId = input<string>();
  readonly stacked = input(false, { transform: flag });
  readonly wide = input(false, { transform: flag });

  /** There is nothing to read but the label. */
  protected readonly bare = computed(() => !this.error() && (this.quietHelp() || !this.help()));
}

/** What the fields have in common. */
@Directive()
abstract class CronField<Field extends CronStringField | CronBooleanField> {
  readonly props = input.required<Pick<CronProps, "form" | "fieldErrors" | "onFormChange">>();
  readonly field = input.required<Field>();
  readonly label = input.required<string>();
  readonly help = input<string | null>();
  readonly required = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  /** The field has a check, and this is where its message is. */
  readonly errorKey = input<CronFieldKey>();

  protected readonly inputId = computed(() => inputIdForField(this.field()));
  protected readonly error = computed(() => {
    const key = this.errorKey();
    return key ? this.props().fieldErrors[key] : undefined;
  });
  protected readonly errorId = computed(() => {
    const key = this.errorKey();
    return key ? errorIdForField(key) : undefined;
  });

  protected change(value: string | boolean): void {
    this.props().onFormChange({ [this.field()]: value });
  }
}

@Directive()
abstract class CronTextField extends CronField<CronStringField> {
  readonly placeholder = input<string>();
  /** The id of a datalist. */
  readonly list = input<string>();
  readonly type = input<"text" | "datetime-local">("text");
  readonly mono = input(false, { transform: flag });

  protected readonly invalid = computed(() =>
    this.errorKey() ? (this.error() ? "true" : "false") : null,
  );

  protected edit(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.change(event.target.value);
  }
}

/** One line of text of the form, as a row or, with `inline`, alone. */
@Component({
  selector: "app-cron-input",
  imports: [CronFieldRow, NgTemplateOutlet],
  template: `
    <ng-template #control>
      <input
        class="settings-input"
        [class.mono]="mono()"
        [id]="inputId()"
        [type]="type()"
        [value]="props().form[field()]"
        [disabled]="disabled()"
        [attr.list]="list() ?? null"
        [attr.aria-label]="inline() ? label() : null"
        [attr.aria-required]="required() ? 'true' : null"
        [attr.aria-invalid]="invalid()"
        [attr.aria-describedby]="error() ? errorId() : null"
        [attr.placeholder]="placeholder() ?? null"
        (input)="edit($event)"
      />
    </ng-template>
    @if (inline()) {
      <ng-container [ngTemplateOutlet]="control" />
    } @else {
      <app-cron-field-row
        [label]="label()"
        [controlId]="inputId()"
        [required]="required()"
        [help]="help()"
        [quietHelp]="quietHelp()"
        [error]="error()"
        [errorId]="errorId()"
      >
        <ng-container [ngTemplateOutlet]="control" />
      </app-cron-field-row>
    }
  `,
  styleUrl: "../../../shared/config-form/styles/field.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronInput extends CronTextField {
  readonly inline = input(false, { transform: flag });
  readonly quietHelp = input(false, { transform: flag });
}

/** A small field in the line below the prompt. Its error is shown by CronTrayErrors. */
@Component({
  selector: "app-cron-tray-input",
  template: `
    <input
      class="settings-input cron-tray-input"
      [class.mono]="mono()"
      [id]="inputId()"
      [type]="type()"
      [value]="props().form[field()]"
      [disabled]="disabled()"
      [title]="help() ?? label()"
      [attr.list]="list() ?? null"
      [attr.aria-label]="label()"
      [attr.aria-required]="required() ? 'true' : null"
      [attr.aria-invalid]="invalid()"
      [attr.aria-describedby]="describedBy()"
      [attr.placeholder]="placeholder() ?? null"
      (input)="edit($event)"
    />
    @if (help(); as help) {
      <span class="sr-only" [id]="inputId() + '-help'">{{ help }}</span>
    }
  `,
  styleUrl: "../../../shared/config-form/styles/field.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronTrayInput extends CronTextField {
  protected readonly describedBy = computed(
    () =>
      [this.help() ? `${this.inputId()}-help` : "", this.error() ? this.errorId() : ""]
        .filter(Boolean)
        .join(" ") || null,
  );
}

/** A choice of the form, as a row or, with `inline`, alone. */
@Component({
  selector: "app-cron-select",
  imports: [ChannelPicker, CronFieldRow, NgTemplateOutlet, SelectPicker],
  template: `
    <ng-template #control>
      @if (channel()) {
        <openclaw-channel-picker
          [triggerId]="inputId()"
          [label]="label()"
          [value]="selected() || 'last'"
          [options]="options()"
          [disabled]="disabled()"
          [invalid]="!!error()"
          [describedBy]="error() ? errorId() : undefined"
          (valueChange)="change($event)"
        />
      } @else {
        <openclaw-select-picker
          [triggerId]="inputId()"
          [label]="label()"
          [value]="selected()"
          [options]="options()"
          [disabled]="disabled()"
          [invalid]="!!error()"
          [describedBy]="error() ? errorId() : undefined"
          (valueChange)="change($event)"
        />
      }
    </ng-template>
    @if (inline()) {
      <ng-container [ngTemplateOutlet]="control" />
    } @else {
      <app-cron-field-row
        [label]="label()"
        [controlId]="inputId()"
        [required]="required()"
        [help]="help()"
        [quietHelp]="quietHelp()"
        [error]="error()"
        [errorId]="errorId()"
      >
        <ng-container [ngTemplateOutlet]="control" />
      </app-cron-field-row>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronSelect extends CronField<CronStringField> {
  readonly options = input.required<readonly ChannelPickerOption[]>();
  /** What the list shows, when it is not what the form holds. */
  readonly value = input<string>();
  /** The options are channels, with their pictures. */
  readonly channel = input(false, { transform: flag });
  readonly inline = input(false, { transform: flag });
  readonly quietHelp = input(false, { transform: flag });

  protected readonly selected = computed(() => this.value() ?? this.props().form[this.field()]);
}

/** Something of the form that is on or off. */
@Component({
  selector: "app-cron-toggle-row",
  imports: [SettingsToggleRow],
  template: `
    <app-settings-toggle-row
      [label]="label()"
      [description]="help()"
      [checked]="props().form[field()]"
      [disabled]="formDisabled()"
      (checkedChange)="change($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronToggleRow {
  readonly props =
    input.required<Pick<CronProps, "form" | "onFormChange" | "busy" | "canManage">>();
  readonly field = input.required<CronBooleanField>();
  readonly label = input.required<string>();
  readonly help = input<string | null>();

  /** A disabled fieldset does not reach the switch of Carbon. */
  protected readonly formDisabled = computed(() => isFormDisabled(this.props()));

  protected change(checked: boolean): void {
    this.props().onFormChange({ [this.field()]: checked });
  }
}
