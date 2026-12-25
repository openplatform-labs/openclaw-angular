import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { objectPropertyKeys } from "@ui/components/config-form.array-items.ts";
import { configLabelInContext } from "@ui/components/config-form.label-context.ts";
import {
  collectLiftedHelp,
  resolveConfigObjectFields,
} from "@ui/components/config-form.node.collection.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import {
  hasConfigSearchCriteria,
  resolveConfigFieldMeta,
} from "@ui/components/config-form.search.ts";
import { configSettingId, configSettingTitleId } from "@ui/lib/config-setting-id.ts";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../carbon/icon.directive";
import { SettingsValue } from "../settings-kit/settings-status";
import { ConfigFieldHelp } from "./config-field-help";
import { ConfigMap } from "./config-map";
import { ConfigNode } from "./config-node";
import { configRowCopy } from "./field-copy";

/**
 * A group of settings behind a line that opens it. Its fields are created when it opens for the
 * first time. The root of a section, and a group with a single setting, show their fields directly.
 */
@Component({
  selector: "app-config-object",
  imports: [
    ConfigFieldHelp,
    forwardRef(() => ConfigMap),
    forwardRef(() => ConfigNode),
    IconDirective,
    NgTemplateOutlet,
    SettingsValue,
  ],
  template: `
    <ng-template #fields>
      @for (field of object().fields; track field.path.at(-1)) {
        <app-config-node [params]="field" />
      }
      @if (object().additional; as additional) {
        <app-config-map [params]="additional" />
      }
    </ng-template>

    @if (!labelled() || params().inlineObject) {
      <ng-container [ngTemplateOutlet]="fields" />
    } @else if (onlyMap()) {
      <app-config-map [params]="onlyMap()!" [heading]="meta()" />
    } @else {
      <details
        #details
        class="cfg-object cfg-block"
        [class.cfg-object--quiet]="params().collapseObjects"
        [open]="startsOpen()"
        (toggle)="toggled(details.open)"
      >
        <summary
          class="settings-row settings-row--nav cfg-object__summary"
          [attr.id]="settingId()"
          [attr.data-settings-info]="settingId() ? null : ''"
        >
          <div class="settings-row__text">
            <span class="settings-row__title" [attr.id]="titleId()"
              ><span>{{ title() }}</span>
              @if (copy().hasHelp) {
                <app-config-field-help
                  [label]="meta().label"
                  [help]="meta().help"
                  [context]="helpContext()"
                />
              }
            </span>
            @if (copy().summary) {
              <span class="settings-row__desc config-field__summary">{{ copy().summary }}</span>
            }
          </div>
          <div class="settings-row__control">
            @if (summary(); as summary) {
              <app-settings-value [value]="summary" />
            }
            <span class="settings-row__chevron cfg-object__chevron"
              ><svg [appIcon]="chevron"></svg
            ></span>
          </div>
        </summary>
        @if (startsOpen() || hasOpened()) {
          <div class="settings-subrows cfg-subrows">
            <ng-container [ngTemplateOutlet]="fields" />
          </div>
        }
      </details>
    }
  `,
  styleUrls: [
    "../settings-kit/styles/row.css",
    "./styles/row.css",
    "./styles/collection.css",
    "./styles/object.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigObject {
  readonly params = input.required<ConfigNodeRenderParams>();

  protected readonly chevron = chevronRight;
  protected readonly hasOpened = signal(false);
  protected readonly object = computed(() => {
    getLocale();
    return resolveConfigObjectFields(this.params());
  });
  protected readonly startsOpen = computed(() => {
    const { collapseObjects, path, searchCriteria } = this.params();
    return (
      hasConfigSearchCriteria(searchCriteria) || (path.length <= 2 && collapseObjects === false)
    );
  });
  protected readonly labelled = computed(() => {
    const { path, showLabel } = this.params();
    return path.length !== 1 && showLabel !== false;
  });
  /** An object without fields of its own is just the list of its entries. */
  protected readonly onlyMap = computed(() =>
    this.labelled() && objectPropertyKeys(this.params().schema).length === 0
      ? this.object().additional
      : null,
  );
  protected readonly meta = computed(() => {
    getLocale();
    const { hints, path, schema } = this.params();
    return resolveConfigFieldMeta(path, schema, hints);
  });
  protected readonly title = computed(() =>
    configLabelInContext(this.meta().label, this.params().contextLabel),
  );
  protected readonly settingId = computed(() => configSettingId(this.params().path));
  protected readonly titleId = computed(() => configSettingTitleId(this.params().path));
  protected readonly helpContext = computed(() => {
    getLocale();
    const { helpContext, hints, path, schema } = this.params();
    return [...(helpContext ?? []), ...collectLiftedHelp(schema, path, hints)];
  });
  protected readonly copy = computed(() =>
    configRowCopy({ ...this.meta(), context: this.helpContext() }),
  );
  protected readonly summary = computed(() => {
    const { path, summarizeObject, value } = this.params();
    const summary: unknown = summarizeObject?.(path, value);
    return typeof summary === "string" ? summary : null;
  });

  protected toggled(open: boolean): void {
    if (open) this.hasOpened.set(true);
  }
}
