import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  linkedSignal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import {
  configValuesEqual,
  isSupportedConfigValueValid,
} from "@ui/components/config-form.constraints.ts";
import { type JsonSchema, schemaType } from "@ui/components/config-form.shared.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { invalidValueMessage, parseCollectionDraft } from "./collection-draft-value";

registerEnglishCatalog(registerSettingsEnglish);

export interface CollectionDraft {
  readonly schema: JsonSchema;
  readonly label: string;
  readonly disabled: boolean;
  readonly identity: string;
  /** Another collection drops the draft. */
  readonly sourceIdentity: unknown;
  /** Set for a map: asks for a key as well. */
  readonly existingKeys?: readonly string[];
  readonly validateKey?: (key: string) => boolean;
  readonly existingValues?: readonly unknown[];
  readonly validateValue?: (value: unknown) => boolean;
}

export interface CollectionDraftCommit {
  readonly key?: string;
  readonly value: unknown;
}

type DraftTarget = "key" | "value";

const EMPTY = {
  open: false,
  key: "",
  value: "",
  isNull: false,
  error: "",
  invalidTarget: null as DraftTarget | null,
};

/** Asks for a new entry of a list or a map when the schema gives no safe value to start with. */
@Component({
  selector: "openclaw-config-form-collection-draft",
  imports: [Button, Checkbox, TranslatePipe],
  template: `
    @if (visible()) {
      <div class="settings-row settings-row--stacked cfg-collection-draft" data-settings-info>
        <div class="settings-row__control">
          <div class="cfg-collection-draft__controls">
            @if (draft().existingKeys) {
              <input
                #key
                data-collection-draft-key
                type="text"
                class="settings-input"
                [attr.aria-label]="'configForm.key' | t"
                [attr.aria-describedby]="errorId()"
                [attr.aria-invalid]="state().invalidTarget === 'key'"
                [attr.placeholder]="'configForm.key' | t"
                [value]="state().key"
                (input)="edit({ key: key.value })"
              />
            }
            @if (canUseNull()) {
              <app-checkbox
                data-collection-draft-null
                [label]="'configForm.nullValue' | t"
                [checked]="state().isNull"
                (checkedChange)="edit({ isNull: $event })"
              />
            }
            @if (inputType(); as type) {
              <input
                #value
                data-collection-draft-value
                class="settings-input"
                [type]="type"
                [attr.aria-label]="valueLabel()"
                [attr.aria-describedby]="errorId()"
                [attr.aria-invalid]="state().invalidTarget === 'value'"
                [value]="state().value"
                [disabled]="state().isNull"
                (input)="edit({ value: value.value })"
              />
            } @else {
              <textarea
                #value
                data-collection-draft-value
                class="settings-input"
                rows="2"
                [attr.aria-label]="valueLabel()"
                [attr.aria-describedby]="errorId()"
                [attr.aria-invalid]="state().invalidTarget === 'value'"
                [attr.placeholder]="'configForm.jsonValue' | t"
                [value]="state().value"
                [disabled]="state().isNull"
                (input)="edit({ value: value.value })"
              ></textarea>
            }
            <span
              class="cfg-field__error"
              role="alert"
              [id]="errorId()"
              [hidden]="!state().error"
              >{{ state().error }}</span
            >
            <div class="cfg-collection-draft__actions">
              <button appButton type="button" (click)="commit()">
                {{ (draft().existingKeys ? "configForm.addEntry" : "configForm.add") | t }}
              </button>
              <button appButton type="button" kind="ghost" (click)="close()">
                {{ "common.cancel" | t }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ["../settings-kit/styles/row.css", "./styles/field.css", "./styles/collection.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'", "[attr.id]": "draftId()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigCollectionDraft {
  readonly draftId = input.required<string>();
  readonly draft = input.required<CollectionDraft>();
  /** Takes the entry. Returns false when it cannot be added. */
  readonly accept = input.required<(entry: CollectionDraftCommit) => boolean>();

  private readonly keyInput = viewChild<ElementRef<HTMLInputElement>>("key");
  private readonly valueInput =
    viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>("value");
  private readonly scope = computed(
    () => ({ identity: this.draft().identity, source: this.draft().sourceIdentity }),
    {
      equal: (previous, next) =>
        previous.identity === next.identity &&
        (Object.is(previous.source, next.source) ||
          configValuesEqual(previous.source, next.source)),
    },
  );
  protected readonly state = linkedSignal<unknown, typeof EMPTY>({
    source: this.scope,
    computation: () => EMPTY,
  });
  protected readonly visible = computed(() => this.state().open && !this.draft().disabled);
  protected readonly errorId = computed(() => `${this.draftId()}-error`);
  protected readonly valueLabel = computed(() => `${t("configForm.add")}: ${this.draft().label}`);
  protected readonly canUseNull = computed(() =>
    isSupportedConfigValueValid(this.draft().schema, null),
  );
  /** Null for a value that is written as JSON. */
  protected readonly inputType = computed(() => {
    const type = schemaType(this.draft().schema);
    return type === "string" ? "text" : type === "number" || type === "integer" ? "number" : null;
  });

  constructor() {
    const shown = computed(() => this.visible() && this.valueInput() !== undefined);
    afterRenderEffect({
      write: () => {
        if (!shown()) return;
        untracked(() => {
          this.reportValidity();
          this.valueInput()?.nativeElement.focus();
        });
      },
    });
  }

  open(): void {
    if (!this.draft().disabled) this.state.update((state) => ({ ...state, open: true }));
  }

  protected edit(patch: Partial<typeof EMPTY>): void {
    this.state.update((state) => ({ ...state, ...patch, error: "", invalidTarget: null }));
    this.reportValidity();
  }

  /** Back to the button that opened the form, which goes away with the focus in it. */
  protected close(): void {
    this.state.set(EMPTY);
    document.querySelector<HTMLElement>(`[aria-controls="${this.draftId()}"]`)?.focus();
  }

  protected commit(): void {
    const { disabled, existingKeys, existingValues, schema, validateKey, validateValue } =
      this.draft();
    if (disabled) return;
    const { isNull, key: typedKey, value: text } = this.state();
    const parsed = parseCollectionDraft(schema, text, isNull);
    if (!parsed.ok) {
      this.fail("value", parsed.message);
      return;
    }
    const { value } = parsed;
    if (!isSupportedConfigValueValid(schema, value)) {
      this.fail("value", invalidValueMessage(schema));
      return;
    }
    if (
      existingValues?.some((existing) => configValuesEqual(existing, value)) ||
      validateValue?.(value) === false
    ) {
      this.fail("value", t("configForm.invalidString"));
      return;
    }
    const key = typedKey.trim();
    if (existingKeys && (!key || existingKeys.includes(key) || validateKey?.(key) === false)) {
      this.fail("key", t("configForm.invalidString"));
      return;
    }
    if (this.accept()(existingKeys ? { key, value } : { value })) this.close();
    else this.fail("value", t("configForm.invalidString"));
  }

  private fail(target: DraftTarget, message: string): void {
    this.state.update((state) => ({ ...state, invalidTarget: target, error: message }));
    this.reportValidity();
    (target === "key" ? this.keyInput : this.valueInput)()?.nativeElement.focus();
  }

  private reportValidity(): void {
    const { error, invalidTarget } = this.state();
    this.keyInput()?.nativeElement.setCustomValidity(invalidTarget === "key" ? error : "");
    this.valueInput()?.nativeElement.setCustomValidity(invalidTarget === "value" ? error : "");
  }
}
