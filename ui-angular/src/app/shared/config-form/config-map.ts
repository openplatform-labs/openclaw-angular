import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import { defaultValue, NO_SAFE_DEFAULT } from "@ui/components/config-form.constraints.ts";
import { configLabelInContext } from "@ui/components/config-form.label-context.ts";
import {
  configChildRenderOptions,
  type ConfigNodeRenderParams,
  getSensitiveRenderState,
  isAnySchema,
  jsonValue,
} from "@ui/components/config-form.node.shared.ts";
import { resolveConfigMapSearch } from "@ui/components/config-form.search.ts";
import { configFieldId } from "@ui/components/config-form.shared.ts";
import { containsRedactedSentinel, copyWithPathPatch } from "@ui/lib/config-form-utils.ts";
import { configSettingId, configSettingTitleId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../ui/button";
import { CollectionDraftSource } from "./collection-draft-source";
import { CollectionFocus } from "./collection-focus";
import {
  type CollectionDraft,
  type CollectionDraftCommit,
  ConfigCollectionDraft,
} from "./config-collection-draft";
import { ConfigFieldHelp } from "./config-field-help";
import { ConfigFieldRow } from "./config-field-row";
import { ConfigJsonInput } from "./config-json-input";
import { ConfigNode } from "./config-node";
import { ConfigRemoveButton } from "./config-remove-button";
import { configRowCopy } from "./field-copy";
import { progressiveList } from "./progressive-list";

/** `schema` describes one entry, `value` holds all of them. */
export type ConfigMapParams = ConfigNodeRenderParams & {
  value: Record<string, unknown>;
  /** Names that the schema gives to fields of their own. */
  reservedKeys: Set<string>;
  validateKey: (key: string) => boolean;
};

@Component({
  selector: "app-config-map-row",
  imports: [
    ConfigFieldRow,
    ConfigJsonInput,
    forwardRef(() => ConfigNode),
    ConfigRemoveButton,
    TranslatePipe,
  ],
  template: `
    <div
      class="settings-row cfg-collection-row"
      [attr.id]="settingId()"
      [attr.data-settings-info]="settingId() ? null : ''"
    >
      <div class="settings-row__text">
        <input
          #key
          type="text"
          class="settings-input"
          [attr.placeholder]="'configForm.key' | t"
          [attr.aria-label]="('configForm.key' | t) + ': ' + entryKey()"
          [attr.aria-describedby]="renameError() ? errorId() : null"
          [value]="entryKey()"
          [disabled]="params().disabled"
          (input)="renameError.set('')"
          (change)="rename(key)"
        />
        <span class="cfg-field__error" role="alert" [id]="errorId()" [hidden]="!renameError()">{{
          renameError()
        }}</span>
      </div>
      <div class="settings-row__control">
        <app-config-remove-button
          [label]="'configForm.removeEntryKey' | t: { key: entryKey() }"
          [disabled]="params().disabled"
          [rowKey]="entryKey()"
          [focusOrder]="focusOrder()"
          [remove]="remove"
        />
      </div>
    </div>
    @if (anySchema()) {
      <app-config-field-row stacked [field]="{ label: entryKey(), showLabel: false }">
        <app-config-json-input
          isRequired
          [schema]="params().schema"
          [path]="valuePath()"
          [label]="entryKey() + ': ' + ('configForm.jsonValue' | t)"
          [sourceValue]="entryValue()"
          [text]="text()"
          [rows]="2"
          [sensitiveState]="sensitiveState()"
          [disabled]="params().disabled"
          [hints]="params().hints"
          [secretFields]="params().secretFields"
          [onPatch]="params().onPatch"
          [onToggleSensitivePath]="params().onToggleSensitivePath"
        />
      </app-config-field-row>
    } @else {
      <app-config-node [params]="node()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigMapRow {
  readonly params = input.required<ConfigMapParams>();
  readonly entryKey = input.required<string>();
  readonly anySchema = input.required<boolean>();
  readonly focusOrder = input.required<CollectionFocus<string>>();

  protected readonly renameError = signal("");
  protected readonly entryValue = computed(() => this.params().value[this.entryKey()]);
  protected readonly text = computed(() => jsonValue(this.entryValue()));
  protected readonly valuePath = computed(() => [...this.params().path, this.entryKey()]);
  protected readonly settingId = computed(() => configSettingId(this.valuePath()));
  protected readonly errorId = computed(() => configFieldId(this.valuePath(), "key-error"));
  protected readonly sensitiveState = computed(() => {
    const { hints, isSensitivePathRevealed, revealSensitive } = this.params();
    return getSensitiveRenderState({
      path: this.valuePath(),
      value: this.entryValue(),
      hints,
      revealSensitive: revealSensitive ?? false,
      isSensitivePathRevealed,
    });
  });
  protected readonly node = computed((): ConfigNodeRenderParams => {
    const params = this.params();
    return {
      ...configChildRenderOptions(params),
      schema: params.schema,
      value: this.entryValue(),
      path: this.valuePath(),
      isRequired: true,
      sourceIdentity: this.entryValue(),
      controlIdentity: params.value,
      searchCriteria: params.searchCriteria,
      showLabel: false,
      contextLabel: params.contextLabel,
      onPatch: params.onPatch,
    };
  });

  protected readonly remove = (): boolean => {
    const { onPatch, path, value } = this.params();
    const next = { ...value };
    delete next[this.entryKey()];
    return onPatch(path, next) !== false;
  };

  protected rename(field: HTMLInputElement): void {
    this.renameError.set("");
    const { onPatch, path, value } = this.params();
    const key = this.entryKey();
    const nextKey = field.value.trim();
    if (nextKey !== key) {
      let problem = this.renameProblem(nextKey);
      if (!problem) {
        const next = { ...value, [nextKey]: value[key] };
        delete next[key];
        if (onPatch(path, next) !== false) return;
        problem = t("configForm.renameChangeRejected");
      }
      this.renameError.set(t("configForm.renameRejected", { reason: problem }));
    }
    field.value = key;
  }

  private renameProblem(nextKey: string): string {
    const { reservedKeys, validateKey, value } = this.params();
    if (Object.hasOwn(value, nextKey) || reservedKeys.has(nextKey)) {
      return t("configForm.renameDuplicateKey");
    }
    if (!nextKey || !validateKey(nextKey)) return t("configForm.renameInvalidKey");
    // The gateway finds a hidden secret by its path. Under another name it would be lost.
    return containsRedactedSentinel(this.entryValue()) ? t("configForm.renameRedactedBlocked") : "";
  }
}

/** Entries whose names people choose. "Add" makes up a name, or asks when a value is needed. */
@Component({
  selector: "app-config-map",
  imports: [Button, ConfigCollectionDraft, ConfigFieldHelp, ConfigMapRow, TranslatePipe],
  template: `
    @if (content().visible) {
      <div class="cfg-block cfg-map" [attr.aria-busy]="rows.pending() ? 'true' : null">
        <div
          class="settings-row cfg-collection-row"
          [attr.id]="settingId()"
          [attr.data-settings-info]="settingId() ? null : ''"
        >
          @if (heading(); as heading) {
            <div class="settings-row__text">
              <span class="settings-row__title" [attr.id]="titleId()"
                ><span>{{ title() }}</span>
                @if (copy()?.hasHelp) {
                  <app-config-field-help
                    [label]="heading.label"
                    [help]="heading.help"
                    [context]="params().helpContext"
                  />
                }
              </span>
              @if (copy()?.summary; as summary) {
                <span class="settings-row__desc config-field__summary">{{ summary }}</span>
              }
            </div>
          } @else if (params().showLabel !== false || params().reservedKeys.size > 0) {
            <div class="settings-row__text">
              <span class="settings-row__title">{{ "configForm.customEntries" | t }}</span>
            </div>
          }
          <div class="settings-row__control">
            <button
              #add
              appButton
              type="button"
              kind="ghost"
              [attr.aria-controls]="content().draftId"
              [icon]="addIcon"
              [disabled]="params().disabled"
              (click)="addEntry()"
            >
              {{ "configForm.add" | t }}
            </button>
          </div>
        </div>
        <openclaw-config-form-collection-draft
          [draftId]="content().draftId"
          [draft]="draft()"
          [accept]="commitDraft"
        />
        @if (content().visibleEntries.length > 0) {
          <div class="settings-subrows cfg-subrows">
            @for (entry of rows.items(); track entry[0]) {
              <app-config-map-row
                [params]="rowParams()"
                [entryKey]="entry[0]"
                [anySchema]="content().anySchema"
                [focusOrder]="focusOrder"
              />
            }
          </div>
        }
      </div>
    }
  `,
  styleUrls: [
    "../settings-kit/styles/row.css",
    "./styles/field.css",
    "./styles/row.css",
    "./styles/collection.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigMap {
  readonly params = input.required<ConfigMapParams>();
  /** For a map that is a setting of its own. Otherwise its row says "Custom entries". */
  readonly heading = input<{ readonly label: string; readonly help?: string }>();

  protected readonly addIcon = add;
  private readonly addButton = viewChild<unknown, ElementRef<HTMLButtonElement>>("add", {
    read: ElementRef,
  });
  private readonly draftView = viewChild(ConfigCollectionDraft);
  private readonly source = computed(() => this.params().sourceIdentity ?? this.params().value);
  private readonly draftSource = new CollectionDraftSource(this.source);

  protected readonly content = computed(() => {
    const params = this.params();
    const anySchema = isAnySchema(params.schema);
    return {
      anySchema,
      entryDefault: anySchema ? {} : defaultValue(params.schema),
      draftId: configFieldId(params.path, "map-draft"),
      ...resolveConfigMapSearch(params),
    };
  });
  protected readonly draft = computed((): CollectionDraft => {
    const { disabled, path, reservedKeys, schema, validateKey, value } = this.params();
    return {
      schema,
      label: t("configForm.customEntries"),
      disabled,
      identity: JSON.stringify(path.filter((segment) => typeof segment === "string")),
      sourceIdentity: this.draftSource.identity(),
      existingKeys: [...new Set([...Object.keys(value), ...reservedKeys])],
      validateKey,
    };
  });
  protected readonly rows = progressiveList(() => this.content().visibleEntries, {
    initial: 2,
    batch: 5,
    enabled: () => this.params().progressive === true,
  });
  protected readonly focusOrder = new CollectionFocus<string>(
    () => this.content().visibleEntries.map(([key]) => key),
    () => this.addButton()?.nativeElement,
  );
  protected readonly settingId = computed(() =>
    this.heading() ? configSettingId(this.params().path) : undefined,
  );
  protected readonly titleId = computed(() => configSettingTitleId(this.params().path));
  protected readonly title = computed(() =>
    configLabelInContext(this.heading()?.label ?? "", this.params().contextLabel),
  );
  protected readonly copy = computed(() => {
    const heading = this.heading();
    return heading && configRowCopy({ ...heading, context: this.params().helpContext });
  });
  protected readonly rowParams = computed((): ConfigMapParams => ({
    ...this.params(),
    onPatch: this.patchEntry,
  }));

  /** Keeps an open draft while the value of an entry changes. */
  private readonly patchEntry: ConfigMapParams["onPatch"] = (path, value) => {
    const { onPatch, path: root, value: entries } = this.params();
    const dispatch = () => onPatch(path, value);
    if (path.length > root.length && root.every((segment, index) => path[index] === segment)) {
      const next = copyWithPathPatch(entries, path.slice(root.length), value, "copy-set");
      if (next.ok) return this.draftSource.editEntry(next.value, dispatch);
    }
    return dispatch();
  };

  protected readonly commitDraft = ({ key, value }: CollectionDraftCommit): boolean => {
    const { onPatch, path, value: entries } = this.params();
    return Boolean(key) && onPatch(path, { ...entries, [key!]: value }) !== false;
  };

  protected addEntry(): void {
    const { entryDefault } = this.content();
    const { onPatch, path, reservedKeys, value } = this.params();
    if (entryDefault !== NO_SAFE_DEFAULT) {
      let index = 1;
      while (Object.hasOwn(value, `custom-${index}`) || reservedKeys.has(`custom-${index}`)) {
        index += 1;
      }
      if (onPatch(path, { ...value, [`custom-${index}`]: entryDefault }) !== false) return;
    }
    this.draftView()?.open();
  }
}
