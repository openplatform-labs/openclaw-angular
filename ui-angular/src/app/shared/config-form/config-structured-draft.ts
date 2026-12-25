import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  linkedSignal,
  ViewEncapsulation,
} from "@angular/core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { isSupportedConfigValueValid } from "@ui/components/config-form.constraints.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { configFieldId, schemaType } from "@ui/components/config-form.shared.ts";
import { copyWithPathPatch } from "@ui/lib/config-form-utils.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { ConfigNode } from "./config-node";

type StructuredValue = Record<string, unknown> | unknown[];

/**
 * An optional object or list that cannot be empty. It collects its fields here and sends the whole
 * value as soon as the schema allows it.
 */
@Component({
  selector: "openclaw-config-form-structured-draft",
  imports: [forwardRef(() => ConfigNode)],
  template: `
    <app-config-node [params]="inner()" />
    @if (state().error; as error) {
      <div
        class="settings-row settings-row--stacked cfg-structured-draft__error"
        data-settings-info
      >
        <div class="settings-row__control">
          <span class="cfg-field__error" role="alert" [id]="errorId()">{{ error }}</span>
        </div>
      </div>
    }
  `,
  styleUrls: ["../settings-kit/styles/row.css", "./styles/field.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "cfg-structured-draft", "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigStructuredDraft {
  readonly params = input.required<ConfigNodeRenderParams>();
  /** Another setting drops the draft, and so does another source. */
  readonly identity = input.required<string>();
  readonly sourceIdentity = input<unknown>();
  readonly initialValue = input.required<StructuredValue>();

  private readonly scope = computed(
    () => ({
      identity: this.identity(),
      sourceIdentity: this.sourceIdentity(),
      initialValue: this.initialValue(),
    }),
    {
      equal: (previous, next) =>
        previous.identity === next.identity &&
        Object.is(previous.sourceIdentity, next.sourceIdentity),
    },
  );
  protected readonly state = linkedSignal<{ value: StructuredValue; error: string }>(() => ({
    value: this.scope().initialValue,
    error: "",
  }));
  protected readonly errorId = computed(() =>
    configFieldId(this.params().path, "structured-draft-error"),
  );
  protected readonly inner = computed((): ConfigNodeRenderParams => ({
    ...this.params(),
    value: this.state().value,
    sourceIdentity: this.state().value,
    controlIdentity: this.state().value,
    structuredDraftOwner: true,
    secretFields: this.secretFields(),
    onPatch: this.patch,
    onRemove: (path) => this.patch(path, undefined),
  }));
  private readonly secretFields = computed((): ConfigSecretFields | undefined => {
    const parent = this.params().secretFields;
    return parent && { ...parent, save: (path, value) => this.saveSecret(parent, path, value) };
  });

  private readonly patch = (path: Array<string | number>, value: unknown): boolean => {
    const { onPatch, path: root, schema } = this.params();
    if (path.length < root.length || !root.every((segment, index) => segment === path[index])) {
      return false;
    }
    const patched = copyWithPathPatch(this.state().value, path.slice(root.length), value);
    if (!patched.ok || !isStructured(patched.value, schemaType(schema))) return false;
    this.state.set({ value: patched.value, error: "" });
    if (!isSupportedConfigValueValid(schema, patched.value)) return true;
    if (onPatch(root, patched.value) !== false) return true;
    this.state.update((state) => ({ ...state, error: t("configForm.draftRejected") }));
    return false;
  };

  /** The gateway stores a secret together with the object that the draft has so far. */
  private async saveSecret(
    parent: ConfigSecretFields,
    path: Array<string | number>,
    value: unknown,
  ): ReturnType<ConfigSecretFields["save"]> {
    const { path: root, schema } = this.params();
    const patched = copyWithPathPatch(this.state().value, path.slice(root.length), value);
    if (!patched.ok || !isStructured(patched.value, schemaType(schema))) {
      return { ok: false, error: t("configForm.draftRejected") };
    }
    const result = await parent.save(root, patched.value);
    if (result.ok) this.state.set({ value: patched.value, error: "" });
    return result;
  }
}

function isStructured(value: unknown, type: string | undefined): value is StructuredValue {
  return type === "array" ? Array.isArray(value) : isRecord(value) && !Array.isArray(value);
}
