import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import { canApplyArrayCandidate } from "@ui/components/config-form.constraints.ts";
import { configLabelInContext } from "@ui/components/config-form.label-context.ts";
import {
  configChildRenderOptions,
  type ConfigNodeRenderParams,
} from "@ui/components/config-form.node.shared.ts";
import { resolveConfigFieldMeta } from "@ui/components/config-form.search.ts";
import { schemaType } from "@ui/components/config-form.shared.ts";
import { configSettingId, configSettingTitleId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { type ArrayContent, bindingRowLabel, resolveArrayContent } from "./array-content";
import { ConfigArrayIdentity } from "./array-identity";
import { CollectionDraftSource } from "./collection-draft-source";
import { CollectionFocus } from "./collection-focus";
import {
  type CollectionDraft,
  type CollectionDraftCommit,
  ConfigCollectionDraft,
} from "./config-collection-draft";
import { ConfigFieldHelp } from "./config-field-help";
import { ConfigFieldRow } from "./config-field-row";
import { ConfigNode } from "./config-node";
import { ConfigRemoveButton } from "./config-remove-button";

let instances = 0;

@Component({
  selector: "app-config-array-row",
  imports: [forwardRef(() => ConfigNode), ConfigRemoveButton],
  template: `
    @if (isObject()) {
      <div class="settings-row cfg-collection-row" data-settings-info>
        <div class="settings-row__text">
          <span class="settings-row__title">#{{ index() + 1 }}</span>
        </div>
        <div class="settings-row__control">
          <app-config-remove-button
            [label]="removeLabel()"
            [disabled]="!canRemove()"
            [rowKey]="rowKey()"
            [focusOrder]="focusOrder()"
            [remove]="remove"
          />
        </div>
      </div>
      <app-config-node [params]="node()" />
    } @else {
      <div
        class="cfg-array__item"
        [class.cfg-array__item--row]="!params().compact"
        [class.cfg-binding-row]="binding() !== undefined"
      >
        @if (binding(); as binding) {
          <span class="settings-row__title cfg-binding-row__identity" [id]="bindingId">{{
            binding
          }}</span>
        }
        <div class="cfg-array__value"><app-config-node [params]="node()" /></div>
        <app-config-remove-button
          [label]="removeLabel()"
          [disabled]="!canRemove()"
          [rowKey]="rowKey()"
          [focusOrder]="focusOrder()"
          [remove]="remove"
        />
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigArrayRow {
  readonly params = input.required<ConfigNodeRenderParams>();
  readonly content = input.required<ArrayContent>();
  readonly index = input.required<number>();
  readonly rowKey = input.required<symbol>();
  readonly focusOrder = input.required<CollectionFocus<symbol>>();

  protected readonly bindingId = `app-config-binding-${(instances += 1)}`;
  private readonly without = computed(() => this.content().items.toSpliced(this.index(), 1));
  protected readonly canRemove = computed(() => {
    const { items, minItems } = this.content();
    const { disabled, schema } = this.params();
    return (
      !disabled &&
      items.length > minItems &&
      canApplyArrayCandidate(schema, items, this.without(), false)
    );
  });
  protected readonly binding = computed(() => {
    const { path } = this.params();
    return path.length === 1 && path[0] === "bindings"
      ? bindingRowLabel(this.content().items, this.index())
      : undefined;
  });
  protected readonly removeLabel = computed(() => {
    const binding = this.binding();
    return binding === undefined
      ? t("configForm.removeItem")
      : t("configForm.removeEntryKey", { key: binding });
  });
  protected readonly node = computed((): ConfigNodeRenderParams => {
    const params = this.params();
    const index = this.index();
    const { childSearchCriteria, inherited, itemSchemaAt, items, label, patchItem } =
      this.content();
    const item = items[index];
    const schema = itemSchemaAt(index);
    return {
      ...configChildRenderOptions(params),
      schema: inherited ? { ...schema, default: item } : schema,
      value: inherited ? undefined : item,
      path: [...params.path, index],
      isRequired: true,
      sourceIdentity: inherited ? undefined : item,
      controlIdentity: items,
      searchCriteria: childSearchCriteria,
      showLabel: false,
      contextLabel: label,
      ariaLabelledBy: this.binding() === undefined ? undefined : this.bindingId,
      onPatch: patchItem,
    };
  });
  protected readonly isObject = computed(
    () => !this.params().compact && schemaType(this.node().schema) === "object",
  );

  protected readonly remove = (): boolean => {
    const { keys, patch } = this.content();
    return this.canRemove() && patch(this.without(), keys.toSpliced(this.index(), 1));
  };
}

/** A list. "Add" appends a default item, or asks for the value when the schema has no safe one. */
@Component({
  selector: "app-config-array",
  imports: [
    Button,
    ConfigArrayRow,
    ConfigCollectionDraft,
    ConfigFieldHelp,
    ConfigFieldRow,
    IconButton,
    TranslatePipe,
  ],
  template: `
    @if (content(); as content) {
      <div class="cfg-block cfg-array">
        <div
          class="settings-row cfg-collection-row"
          [attr.id]="settingId()"
          [attr.data-settings-info]="settingId() ? null : ''"
        >
          <div class="settings-row__text">
            @if (content.showLabel) {
              <span class="settings-row__title" [attr.id]="titleId()"
                ><span>{{ title() }}</span>
                @if (content.showHeaderMeta && content.copy.hasHelp) {
                  <app-config-field-help
                    [label]="content.label"
                    [help]="content.help"
                    [context]="params().helpContext"
                    [defaultValue]="content.defaultText"
                  />
                }
              </span>
              @if (content.showHeaderMeta && content.copy.summary) {
                <span class="settings-row__desc config-field__summary">{{
                  content.copy.summary
                }}</span>
              }
            } @else if (content.showHeaderMeta && (content.copy.summary || content.copy.hasHelp)) {
              <span class="settings-row__desc"
                >{{ content.copy.summary }}
                @if (content.copy.hasHelp) {
                  <app-config-field-help
                    [label]="content.label"
                    [help]="content.help"
                    [defaultValue]="content.defaultText"
                  />
                }
              </span>
            }
          </div>
          <div class="settings-row__control">
            @if (params().compact) {
              <button
                #add
                appIconButton
                [icon]="addIcon"
                [size]="28"
                [label]="'configForm.add' | t"
                [attr.aria-controls]="content.draftId"
                [disabled]="params().disabled || !content.canAdd"
                (click)="content.add(openDraft)"
              ></button>
            } @else {
              <button
                #add
                appButton
                type="button"
                kind="ghost"
                [attr.aria-label]="'configForm.add' | t"
                [attr.aria-controls]="content.draftId"
                [icon]="addIcon"
                [disabled]="params().disabled || !content.canAdd"
                (click)="content.add(openDraft)"
              >
                {{ "configForm.add" | t }}
              </button>
            }
          </div>
        </div>
        <openclaw-config-form-collection-draft
          [draftId]="content.draftId"
          [draft]="draft()!"
          [accept]="commitDraft"
        />
        @if (content.items.length > 0) {
          <div class="settings-subrows">
            @for (key of content.keys; track key) {
              <app-config-array-row
                [params]="params()"
                [content]="content"
                [index]="$index"
                [rowKey]="key"
                [focusOrder]="focusOrder"
              />
            }
          </div>
        }
      </div>
    } @else {
      <app-config-field-row
        [field]="{ label: label(), path: params().path, showLabel: true }"
        [unsupported]="'configForm.unsupportedArray' | t"
        [onOpenRaw]="params().onOpenRaw"
      />
    }
  `,
  styleUrls: ["../settings-kit/styles/row.css", "./styles/row.css", "./styles/collection.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigArray {
  readonly params = input.required<ConfigNodeRenderParams>();

  protected readonly addIcon = add;
  private readonly addButton = viewChild<unknown, ElementRef<HTMLButtonElement>>("add", {
    read: ElementRef,
  });
  private readonly draftView = viewChild(ConfigCollectionDraft);
  private readonly pathKey = computed(() =>
    JSON.stringify(this.params().path.filter((segment) => typeof segment === "string")),
  );
  private readonly identity = computed(() => {
    this.pathKey();
    return new ConfigArrayIdentity();
  });
  private readonly draftSource = new CollectionDraftSource(
    () => this.content()?.draft.sourceIdentity,
  );
  protected readonly content = computed((): ArrayContent | undefined =>
    resolveArrayContent(this.params(), this.identity(), (expected, dispatch) =>
      this.draftSource.editEntry(expected, dispatch),
    ),
  );
  protected readonly draft = computed((): CollectionDraft | undefined => {
    const draft = this.content()?.draft;
    return draft && { ...draft, sourceIdentity: this.draftSource.identity() };
  });
  protected readonly focusOrder = new CollectionFocus<symbol>(
    () => this.content()?.keys ?? [],
    () => this.addButton()?.nativeElement,
  );
  protected readonly label = computed(() => {
    const { hints, path, schema } = this.params();
    return resolveConfigFieldMeta(path, schema, hints).label;
  });
  protected readonly title = computed(() =>
    configLabelInContext(this.label(), this.params().contextLabel),
  );
  protected readonly settingId = computed(() =>
    this.content()?.showLabel ? configSettingId(this.params().path) : undefined,
  );
  protected readonly titleId = computed(() => configSettingTitleId(this.params().path));

  protected readonly openDraft = (): void => this.draftView()?.open();
  protected readonly commitDraft = (entry: CollectionDraftCommit): boolean =>
    this.content()?.commitDraft(entry) ?? false;
}
