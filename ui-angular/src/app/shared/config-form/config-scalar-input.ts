import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { formatInternationalPhoneNumberForDisplay } from "@openclaw/normalization-core/phone-presentation";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import {
  configValuesEqual,
  isSupportedConfigValueValid,
  normalizeNumericValue,
  numericInputConstraints,
} from "@ui/components/config-form.constraints.ts";
import {
  type ConfigNodeRenderParams,
  formatConfigValueText,
  getSensitiveRenderState,
  isSecretRefObject,
  jsonValue,
  resolveConfigFieldPresentation,
} from "@ui/components/config-form.node.shared.ts";
import {
  beginScalarEdit,
  finishScalarEdit,
  type ScalarEditHint,
  scalarEditHintForInput,
  scalarValueBranch,
  syncScalarEditIdentity,
} from "@ui/components/config-form.scalar-edit.ts";
import { configFieldId, hintForPath } from "@ui/components/config-form.shared.ts";
import { isEnvPlaceholder, REDACTED_SENTINEL } from "@ui/lib/config-form-utils.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { flag } from "../carbon/carbon-element";
import { ConfigFieldRow } from "./config-field-row";
import { schemaDefaultValueText } from "./field-copy";
import { NativeDraft, type NativeDraftControl } from "./native-draft";
import { coerceTextInputValue, resolveNumericInput } from "./scalar-value";
import { ConfigSecretField, SecretInput } from "./secret-field";
import { SecretFieldHold, storedSecretState } from "./secret-field-hold";

const COVERED = "••••••••";

/**
 * A text or a number. Text that the schema does not allow stays in the field with a message and is
 * never sent. A stored secret is never shown: typing replaces it.
 */
@Component({
  selector: "app-config-scalar-input",
  imports: [ConfigFieldRow, ConfigSecretField, NgTemplateOutlet, SecretInput],
  template: `
    <ng-template #controlTemplate>
      @if (state().multiline) {
        <textarea
          #control
          class="settings-input settings-input--prose"
          rows="6"
          [appSecretInput]="secret()"
          [class.cfg-redacted]="state().effectiveRedacted"
          [attr.aria-label]="state().field.label"
          [attr.aria-required]="state().field.required ? 'true' : null"
          [attr.aria-describedby]="describedBy()"
          [attr.placeholder]="state().placeholder"
          [attr.title]="state().effectiveRedacted ? state().placeholder : null"
          [disabled]="params().disabled"
          [readOnly]="state().effectiveRedacted"
          (click)="press()"
          (keydown)="key($event)"
          (input)="edit()"
          (change)="change()"
          (blur)="leave()"
        ></textarea>
      } @else {
        <input
          #control
          class="settings-input"
          [type]="state().effectiveInputType"
          [appSecretInput]="secret()"
          [class.cfg-redacted]="state().effectiveRedacted"
          [attr.min]="state().constraints?.min"
          [attr.max]="state().constraints?.max"
          [attr.step]="state().constraints?.step"
          [attr.aria-label]="state().field.label"
          [attr.aria-required]="state().field.required ? 'true' : null"
          [attr.aria-describedby]="describedBy()"
          [attr.placeholder]="state().placeholder"
          [attr.title]="state().effectiveRedacted ? state().placeholder : null"
          [disabled]="params().disabled"
          [readOnly]="state().effectiveRedacted"
          (click)="press()"
          (keydown)="key($event)"
          (input)="edit()"
          (change)="change()"
          (blur)="leave()"
        />
      }
    </ng-template>

    <ng-template #fieldTemplate>
      @if (framed()) {
        <app-config-secret-field
          [hold]="hold"
          [label]="state().field.label"
          [state]="state().sensitiveState!"
          [canToggleStored]="params().onToggleSensitivePath !== undefined"
          [hidesText]="state().hidesText"
          [disabled]="params().disabled"
          (toggleStored)="toggleStored()"
          (save)="saveHeld()"
          (discard)="cancelHeld()"
          ><ng-container [ngTemplateOutlet]="controlTemplate"
        /></app-config-secret-field>
      } @else {
        <ng-container [ngTemplateOutlet]="controlTemplate" />
      }
    </ng-template>

    <app-config-field-row
      [field]="field()"
      [stacked]="state().multiline"
      [errorId]="state().errorId"
      [defaultValue]="defaultText()"
    >
      @if (stepped()) {
        <span class="cfg-stepper">
          @if (!params().compact) {
            <button
              type="button"
              class="cfg-stepper__button"
              [attr.aria-label]="state().field.label + ': -' + state().numericStep"
              [disabled]="params().disabled"
              (click)="step(-1)"
            >
              −
            </button>
          }
          <ng-container [ngTemplateOutlet]="controlTemplate" />
          @if (!params().compact) {
            <button
              type="button"
              class="cfg-stepper__button"
              [attr.aria-label]="state().field.label + ': +' + state().numericStep"
              [disabled]="params().disabled"
              (click)="step(1)"
            >
              +
            </button>
          }
        </span>
      } @else if (state().isPhonePresentation) {
        <span class="settings-phone-presentation">
          <ng-container [ngTemplateOutlet]="fieldTemplate" />
          @if (state().phonePresentation; as presentation) {
            <span class="settings-phone-presentation__value">{{ presentation }}</span>
          }
        </span>
      } @else {
        <ng-container [ngTemplateOutlet]="fieldTemplate" />
      }
    </app-config-field-row>
  `,
  styleUrl: "./styles/field.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigScalarInput {
  readonly params = input.required<ConfigNodeRenderParams>();
  /** `number` without `stepped` is a union of numbers, edited as a bare number field. */
  readonly kind = input<"text" | "number">("text");
  /** A number with a button on each side. */
  readonly stepped = input(false, { transform: flag });

  private readonly control = viewChild<unknown, ElementRef<NativeDraftControl>>("control", {
    read: ElementRef,
  });
  private readonly row = viewChild.required(ConfigFieldRow);
  /** What the owner took last, before it comes back as `params().value`. */
  private patched: { readonly source: unknown; value: unknown } | undefined;

  protected readonly hold = new SecretFieldHold(() => {
    const params = this.params();
    return {
      path: params.path,
      hints: params.hints,
      secretFields: this.stepped() ? undefined : params.secretFields,
      stored: params.value === REDACTED_SENTINEL,
      reference: isSecretRefObject(params.value),
      label: resolveConfigFieldPresentation(params).label,
    };
  });

  protected readonly state = computed(() => this.resolve());
  protected readonly field = computed(() => {
    const { field } = this.state();
    return this.stepped() ? { ...field, placement: undefined } : field;
  });
  protected readonly describedBy = computed(() => {
    const { errorId, field } = this.state();
    return [field.helpId, errorId].filter(Boolean).join(" ");
  });
  protected readonly secret = computed(() => {
    const { sensitiveState } = this.state();
    return (
      !this.stepped() &&
      (this.hold.active() ||
        Boolean(sensitiveState?.isSensitiveField || sensitiveState?.isSensitive))
    );
  });
  protected readonly framed = computed(
    () =>
      this.secret() &&
      !this.state().isStructuredSecretRef &&
      (this.hold.active() || this.params().onToggleSensitivePath !== undefined),
  );
  protected readonly defaultText = computed(() => {
    const { effectiveRedacted, masked } = this.state();
    return effectiveRedacted || masked ? undefined : schemaDefaultValueText(this.params().schema);
  });

  private readonly draft: NativeDraft = new NativeDraft(
    this.control,
    computed(() => this.row().errorElement()),
    this.state,
    {
      preserveFocusedDraft: true,
      onReconciled: (target, current) => {
        syncScalarEditIdentity(target, current.pathKey, current.presentationIdentity);
        if (this.hold.error()) this.draft.setValidity(target, this.hold.error());
      },
    },
  );

  protected press(): void {
    const { isStructuredSecretRef, masked, replaceable, sensitiveState } = this.state();
    if (
      !masked &&
      !replaceable &&
      sensitiveState?.canReveal &&
      sensitiveState.isRedacted &&
      !isStructuredSecretRef
    ) {
      this.toggleStored();
    }
  }

  protected key(event: KeyboardEvent): void {
    const { effectiveValue, multiline } = this.state();
    const params = this.params();
    const handled = this.hold.handleKey(event, {
      multiline,
      save: () => void this.saveHeld(),
      cancel: () => this.cancelHeld(),
    });
    if (handled || !this.stepped() || params.compact || params.value !== undefined) return;
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const target = this.control()?.nativeElement;
    // Empty, but with a default: step from there and not from zero, as the browser would.
    if (effectiveValue !== undefined && target?.value === "" && !target.validity.badInput) {
      event.preventDefault();
      this.step(event.key === "ArrowUp" ? 1 : -1);
    }
  }

  protected edit(): void {
    const target = this.control()?.nativeElement;
    const { effectiveRedacted, initialBranch, revalidate, storedText, textCandidate } =
      this.state();
    if (!target || effectiveRedacted) return;
    const params = this.params();
    if (this.hold.active()) {
      this.hold.edit(target.value, storedText);
      revalidate(target);
      return;
    }
    if (params.commitOnBlur) {
      if (!this.stepped()) beginScalarEdit(target, initialBranch);
      revalidate(target);
      return;
    }
    if (this.kind() === "number" && target instanceof HTMLInputElement) {
      const next = resolveNumericInput(target, params);
      if (this.draft.setValidity(target, next.message)) this.commit(target, next.parsed);
      return;
    }
    const next = textCandidate(target.value, beginScalarEdit(target, initialBranch));
    if (this.draft.setValidity(target, next.message)) this.commit(target, next.candidate);
  }

  protected change(): void {
    if (!this.params().commitOnBlur && (this.stepped() || this.kind() !== "number")) {
      this.settle(!this.stepped());
    }
  }

  protected leave(): void {
    const target = this.control()?.nativeElement;
    if (!target) return;
    if (this.params().commitOnBlur && target.value !== this.state().renderedValue) {
      this.settle(true);
    }
    if (!this.stepped()) finishScalarEdit(target);
  }

  protected step(direction: -1 | 1): void {
    const { disabled, onPatch, path, schema } = this.params();
    if (disabled) return;
    const { effectiveValue, numericStep } = this.state();
    const current = Number(effectiveValue);
    const base = Number.isFinite(current) ? current : 0;
    const candidate = normalizeNumericValue(base + direction * numericStep, schema);
    if (isSupportedConfigValueValid(schema, candidate)) onPatch(path, candidate);
  }

  protected toggleStored(): void {
    const { onToggleSensitivePath, path } = this.params();
    onToggleSensitivePath?.(path);
  }

  protected async saveHeld(): Promise<void> {
    const target = this.control()?.nativeElement;
    if (!target) return;
    const { initialBranch, textCandidate } = this.state();
    const next = textCandidate(target.value, beginScalarEdit(target, initialBranch));
    finishScalarEdit(target);
    if (!this.draft.setValidity(target, next.message)) return;
    if (await this.hold.save(next.candidate)) target.focus();
    else this.draft.setValidity(target, this.hold.error());
  }

  protected cancelHeld(): void {
    this.hold.cancel();
    this.control()?.nativeElement.focus();
  }

  /** Sends the finished text, in its normal form. */
  private settle(allowClear: boolean): void {
    const target = this.control()?.nativeElement;
    const { effectiveRedacted, initialBranch, isPhonePresentation, textCandidate } = this.state();
    if (!target || effectiveRedacted || this.hold.active()) return;
    const params = this.params();
    if (this.kind() === "number" && target instanceof HTMLInputElement) {
      const next = resolveNumericInput(target, params);
      if (this.stepped() && next.parsed !== undefined) {
        next.parsed = normalizeNumericValue(next.parsed, params.schema);
        next.message = isSupportedConfigValueValid(params.schema, next.parsed)
          ? ""
          : t("configForm.invalidNumber");
        target.value = formatConfigValueText(next.parsed);
      }
      if (
        this.draft.setValidity(target, next.message) &&
        (allowClear || next.parsed !== undefined)
      ) {
        this.commit(target, next.parsed, true);
      }
      return;
    }
    const editHint = beginScalarEdit(target, initialBranch);
    const typed = textCandidate(target.value, editHint);
    let next = typed;
    if (typed.message || isPhonePresentation) {
      const normalized = target.value.trim();
      next = textCandidate(normalized, editHint);
      if (!next.message) target.value = normalized;
    }
    this.draft.setValidity(target, next.message ? typed.message : "");
    if (!next.message) this.commit(target, next.candidate, true);
    finishScalarEdit(target);
  }

  private commit(target: NativeDraftControl, candidate: unknown, skipUnchanged = false): void {
    const { onPatch, path, value } = this.params();
    if (!this.patched || !Object.is(this.patched.source, value)) {
      this.patched = { source: value, value };
    }
    if (skipUnchanged && configValuesEqual(this.patched.value, candidate)) return;
    if (onPatch(path, candidate) !== false) {
      this.patched.value = candidate;
      return;
    }
    const { renderedValue, revalidate } = this.state();
    target.value = renderedValue;
    revalidate(target);
  }

  private resolve() {
    const params = this.params();
    const { schema, value, path, hints, isRequired } = params;
    const stepped = this.stepped();
    const kind = this.kind();
    const locale = getLocale();
    const hint = hintForPath(path, hints);
    const sensitiveState = stepped ? undefined : getSensitiveRenderState(params);
    const isStructuredSecretRef = !stepped && isSecretRefObject(value);
    const rawAvailable = params.rawAvailable ?? true;
    const masked = sensitiveState?.isMasked;
    const heldText = this.hold.text();
    const storedRedacted =
      (sensitiveState?.isRedacted && !masked) ||
      sensitiveState?.sentinelRedacted ||
      isStructuredSecretRef;
    const { envVar, replaceable } = storedSecretState(this.hold, {
      stored: Boolean(sensitiveState?.sentinelRedacted),
      path,
      secretFields: params.secretFields,
      replaceStoredSecrets: params.replaceStoredSecrets,
    });
    const effectiveRedacted = storedRedacted && heldText === undefined && !replaceable;

    const redactedPlaceholder = () => {
      if (envVar) return t("configForm.environmentSecret", { name: envVar });
      if (isStructuredSecretRef) {
        return t(
          rawAvailable ? "configForm.structuredSecretRaw" : "configForm.structuredSecretFile",
        );
      }
      return !masked && sensitiveState?.canReveal && params.onToggleSensitivePath
        ? t("configForm.redactedPlaceholder")
        : COVERED;
    };
    const plainPlaceholder = () =>
      hint?.placeholder ??
      (!masked && schema.default !== undefined
        ? t("configForm.defaultValue", { value: formatConfigValueText(schema.default) })
        : null);

    const displayValue = storedRedacted
      ? ""
      : !stepped && isRecord(value)
        ? jsonValue(value)
        : (value ?? (params.compact ? schema.default : undefined) ?? "");
    const storedText = formatConfigValueText(displayValue);
    const shownText = heldText ?? (typeof value === "string" ? value : "");
    const hidesText =
      this.hold.active() &&
      !params.revealSensitive &&
      !sensitiveState?.isRevealed &&
      !isEnvPlaceholder(shownText);
    const effectiveInputType = this.hold.revealed()
      ? "text"
      : masked || replaceable || hidesText
        ? "password"
        : sensitiveState?.isSensitive && !effectiveRedacted
          ? "text"
          : kind;
    const isPhonePresentation = !stepped && hint?.presentation === "phone-number";
    const effectiveValue = value !== undefined ? value : schema.default;
    const initialBranch = scalarValueBranch(effectiveValue);
    const constraints = stepped ? numericInputConstraints(schema) : undefined;

    const invalidString = t("configForm.invalidString");
    const invalidNumber = t("configForm.invalidNumber");
    const holdsEdit = this.hold.active();
    const textCandidate = (raw: string, editHint: ScalarEditHint) => {
      if (holdsEdit && raw.includes(REDACTED_SENTINEL)) {
        return { candidate: undefined, message: invalidString };
      }
      const candidate = coerceTextInputValue(raw, schema, editHint);
      const valid = isSupportedConfigValueValid(schema, candidate);
      const clearOptional = raw === "" && !isRequired && !valid;
      return {
        candidate: clearOptional ? undefined : candidate,
        message: valid || clearOptional ? "" : invalidString,
      };
    };

    return {
      field: resolveConfigFieldPresentation(params),
      errorId: configFieldId(path, "scalar-error"),
      sensitiveState,
      isStructuredSecretRef,
      masked,
      replaceable,
      hidesText,
      effectiveRedacted,
      placeholder: replaceable
        ? COVERED
        : effectiveRedacted
          ? redactedPlaceholder()
          : plainPlaceholder(),
      effectiveValue,
      initialBranch,
      effectiveInputType,
      multiline:
        hint?.multiline === true &&
        kind === "text" &&
        !sensitiveState?.isSensitive &&
        !sensitiveState?.isSensitiveField,
      isPhonePresentation,
      phonePresentation:
        isPhonePresentation && !effectiveRedacted && !masked && typeof value === "string"
          ? formatInternationalPhoneNumberForDisplay(value, locale)
          : undefined,
      controlIdentity: params.controlIdentity ?? params.sourceIdentity ?? value,
      sourceIdentity: params.sourceIdentity ?? value,
      pathKey: configFieldId(
        path.filter((segment) => typeof segment === "string"),
        "scalar-identity",
      ),
      storedText,
      renderedValue: heldText ?? storedText,
      presentationIdentity: stepped
        ? "number"
        : [
            effectiveRedacted ? "redacted" : "visible",
            effectiveInputType,
            isPhonePresentation ? "phone" : "plain",
            isStructuredSecretRef ? (rawAvailable ? "secret-raw" : "secret-file") : "scalar",
          ].join(":"),
      constraints,
      numericStep: typeof constraints?.step === "number" ? constraints.step : 1,
      textCandidate,
      revalidate: (target: NativeDraftControl): void => {
        const unchecked = effectiveRedacted || (replaceable && target.value === "");
        const message = unchecked
          ? ""
          : kind === "number" && target instanceof HTMLInputElement
            ? resolveNumericInput(target, { schema, isRequired }, invalidNumber).message
            : textCandidate(target.value, scalarEditHintForInput(target, initialBranch)).message;
        this.draft.setValidity(target, message);
      },
    };
  }
}
