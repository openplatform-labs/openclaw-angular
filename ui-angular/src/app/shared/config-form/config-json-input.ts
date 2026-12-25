import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ConfigUiHints } from "@ui/api/types.ts";
import {
  configValuesEqual,
  isSupportedConfigValueValid,
} from "@ui/components/config-form.constraints.ts";
import {
  configFieldRequiresInput,
  type ConfigNodeRenderParams,
  getSensitiveRenderState,
  isSecretRefObject,
  jsonValue,
  resolveConfigFieldPresentation,
  type SensitiveRenderState,
} from "@ui/components/config-form.node.shared.ts";
import { configFieldId, type JsonSchema } from "@ui/components/config-form.shared.ts";
import { REDACTED_SENTINEL } from "@ui/lib/config-form-utils.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { ConfigFieldRow } from "./config-field-row";
import { schemaDefaultValueText } from "./field-copy";
import { NativeDraft } from "./native-draft";
import { ConfigSecretField, SecretInput } from "./secret-field";
import { SecretFieldHold, storedSecretState } from "./secret-field-hold";

const COVERED = "••••••••";

/** A value as JSON text. It is sent when the field is left, and only when the schema allows it. */
@Component({
  selector: "app-config-json-input",
  imports: [ConfigSecretField, NgTemplateOutlet, SecretInput, TranslatePipe],
  template: `
    <ng-template #controlTemplate>
      <textarea
        #control
        class="settings-input"
        aria-invalid="false"
        [appSecretInput]="secret()"
        [class.cfg-redacted]="lockedRedacted()"
        [attr.aria-label]="labelledBy() ? null : label()"
        [attr.aria-labelledby]="labelledBy()"
        [attr.aria-required]="requiresInput() ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
        [attr.placeholder]="placeholder()"
        [rows]="rows()"
        [disabled]="disabled()"
        [readOnly]="lockedRedacted()"
        (click)="press()"
        (input)="edit()"
        (change)="change()"
      ></textarea>
    </ng-template>
    @if (showRequiredCue() && requiresInput()) {
      <span class="settings-row__desc" aria-hidden="true">{{ "configForm.required" | t }}</span>
    }
    @if (framed()) {
      <app-config-secret-field
        multiline
        [hold]="hold"
        [label]="label()"
        [state]="sensitiveState()"
        [canToggleStored]="onToggleSensitivePath() !== undefined"
        [disabled]="disabled()"
        (toggleStored)="toggleStored()"
        (save)="saveHeld()"
        (discard)="cancelHeld()"
        ><ng-container [ngTemplateOutlet]="controlTemplate"
      /></app-config-secret-field>
    } @else {
      <ng-container [ngTemplateOutlet]="controlTemplate" />
    }
    <span #error class="cfg-field__error" role="alert" hidden [id]="errorId()"></span>
  `,
  styleUrl: "./styles/field.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "cfg-json-editor" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigJsonInput {
  readonly schema = input.required<JsonSchema>();
  readonly path = input.required<Array<string | number>>();
  readonly label = input.required<string>();
  /** The id of a text that names the field instead. */
  readonly labelledBy = input<string>();
  readonly descriptionId = input<string>();
  /** The text changes only when this value does. */
  readonly sourceValue = input<unknown>();
  readonly text = input.required<string>();
  readonly rows = input(3);
  readonly sensitiveState = input.required<SensitiveRenderState>();
  readonly disabled = input(false, { transform: flag });
  readonly isRequired = input(false, { transform: flag });
  /** False when the row says "Required" already. */
  readonly showRequiredCue = input(true, { transform: flag });
  readonly hints = input<ConfigUiHints>({});
  readonly secretFields = input<ConfigSecretFields>();
  readonly onPatch = input.required<ConfigNodeRenderParams["onPatch"]>();
  readonly onToggleSensitivePath = input<ConfigNodeRenderParams["onToggleSensitivePath"]>();

  private readonly control = viewChild<ElementRef<HTMLTextAreaElement>>("control");
  private readonly error = viewChild<ElementRef<HTMLElement>>("error");

  protected readonly hold = new SecretFieldHold(() => ({
    path: this.path(),
    hints: this.hints(),
    secretFields: this.secretFields(),
    stored: this.sensitiveState().sentinelRedacted,
    reference: isSecretRefObject(this.sourceValue()),
    label: this.label(),
  }));
  private readonly stored = computed(() =>
    storedSecretState(this.hold, {
      stored: this.sensitiveState().sentinelRedacted,
      path: this.path(),
      secretFields: this.secretFields(),
      replaceStoredSecrets: undefined,
    }),
  );
  protected readonly errorId = computed(() => configFieldId(this.path(), "json-error"));
  protected readonly describedBy = computed(() =>
    [this.descriptionId(), this.errorId()].filter(Boolean).join(" "),
  );
  protected readonly requiresInput = computed(() =>
    configFieldRequiresInput({ schema: this.schema(), isRequired: this.isRequired() }),
  );
  protected readonly lockedRedacted = computed(
    () => this.sensitiveState().isRedacted && !this.stored().replaceable,
  );
  private readonly sensitive = computed(() =>
    Boolean(this.sensitiveState().isSensitiveField || this.sensitiveState().isSensitive),
  );
  protected readonly secret = computed(() => this.hold.active() || this.sensitive());
  protected readonly framed = computed(
    () => this.hold.active() || (this.sensitive() && this.onToggleSensitivePath() !== undefined),
  );
  protected readonly placeholder = computed(() => {
    const { envVar, replaceable } = this.stored();
    const { canReveal, isRedacted } = this.sensitiveState();
    if (replaceable) return COVERED;
    if (envVar) return t("configForm.environmentSecret", { name: envVar });
    if (!isRedacted) return t("configForm.jsonValue");
    return canReveal && this.onToggleSensitivePath()
      ? t("configForm.redactedPlaceholder")
      : COVERED;
  });
  private readonly storedText = computed(() =>
    this.sensitiveState().isRedacted ? "" : this.text(),
  );
  private readonly renderedText = computed(() => this.hold.text() ?? this.storedText());

  private readonly draft: NativeDraft = new NativeDraft(
    this.control,
    this.error,
    () => ({
      sourceIdentity: this.sourceValue(),
      renderedValue: this.renderedText(),
      pathKey: JSON.stringify(this.path().filter((segment) => typeof segment === "string")),
      presentationIdentity: "json",
    }),
    { sourceEquals: configValuesEqual },
  );

  protected press(): void {
    if (this.lockedRedacted() && this.sensitiveState().canReveal) this.toggleStored();
  }

  protected toggleStored(): void {
    this.onToggleSensitivePath()?.(this.path());
  }

  protected edit(): void {
    const target = this.control()?.nativeElement;
    if (!target || this.lockedRedacted()) return;
    if (this.hold.active()) this.hold.edit(target.value, this.storedText());
    this.check(target);
  }

  protected change(): void {
    const target = this.control()?.nativeElement;
    if (!target || this.sensitiveState().isRedacted || this.hold.active()) return;
    const next = this.check(target);
    if (next.valid && this.onPatch()(this.path(), next.candidate) === false) {
      target.value = this.renderedText();
      this.check(target);
    }
  }

  protected async saveHeld(): Promise<void> {
    const target = this.control()?.nativeElement;
    if (!target) return;
    const next = this.check(target);
    if (!next.valid) return;
    if (await this.hold.save(next.candidate)) target.focus();
    else this.draft.setValidity(target, this.hold.error());
  }

  protected cancelHeld(): void {
    this.hold.cancel();
    this.control()?.nativeElement.focus();
  }

  private check(target: HTMLTextAreaElement): { valid: boolean; candidate?: unknown } {
    const raw = target.value.trim();
    let valid = !(this.isRequired() && !raw);
    let candidate: unknown;
    if (this.hold.active() && raw.includes(REDACTED_SENTINEL)) {
      valid = false;
    } else if (raw) {
      try {
        candidate = JSON.parse(raw);
        valid = isSupportedConfigValueValid(this.schema(), candidate);
      } catch {
        valid = false;
      }
    }
    this.draft.setValidity(target, valid ? "" : t("configForm.invalidJson"));
    return { valid, candidate };
  }
}

/** The JSON field in a row of its own, for a value that no other control can edit. */
@Component({
  selector: "app-config-json-row",
  imports: [ConfigFieldRow, ConfigJsonInput],
  template: `
    <app-config-field-row
      stacked
      [field]="field()"
      [defaultValue]="sensitiveState().isRedacted ? undefined : defaultText()"
    >
      <app-config-json-input
        [schema]="params().schema"
        [path]="params().path"
        [label]="field().label"
        [labelledBy]="params().ariaLabelledBy"
        [descriptionId]="field().helpId"
        [sourceValue]="params().sourceIdentity ?? params().value"
        [text]="text()"
        [sensitiveState]="sensitiveState()"
        [disabled]="params().disabled"
        [isRequired]="params().isRequired ?? false"
        [showRequiredCue]="false"
        [hints]="params().hints"
        [secretFields]="params().secretFields"
        [onPatch]="params().onPatch"
        [onToggleSensitivePath]="params().onToggleSensitivePath"
      />
    </app-config-field-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigJsonRow {
  readonly params = input.required<ConfigNodeRenderParams>();

  protected readonly field = computed(() => resolveConfigFieldPresentation(this.params()));
  protected readonly sensitiveState = computed(() => getSensitiveRenderState(this.params()));
  protected readonly defaultText = computed(() => schemaDefaultValueText(this.params().schema));
  protected readonly text = computed(() => {
    const { schema, value } = this.params();
    return jsonValue(value !== undefined ? value : schema.default);
  });
}
