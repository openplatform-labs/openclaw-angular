import {
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  inject,
  input,
  output,
  TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { SECTION_META } from "@ui/components/config-form.meta.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import {
  matchesConfigSectionSearch,
  parseConfigSearchQuery,
} from "@ui/components/config-form.search.ts";
import { hintForPath, schemaType } from "@ui/components/config-form.shared.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { getLocale, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SettingsPage } from "../settings-kit/settings-page";
import { SettingsEmpty } from "../settings-kit/settings-status";
import { InlineAlert } from "../ui/inline-alert";
import { type ConfigFormData, type ConfigFormSection, ConfigSection } from "./config-section";
import { progressiveList } from "./progressive-list";

registerEnglishCatalog(registerSettingsEnglish);

/** Buttons beside the heading of the section: `<ng-template appConfigFormActions>…</ng-template>`. */
@Directive({ selector: "ng-template[appConfigFormActions]" })
export class ConfigFormActions {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/** Rows above the common settings: `<ng-template appConfigFormPrelude>…</ng-template>`. */
@Directive({ selector: "ng-template[appConfigFormPrelude]" })
export class ConfigFormPrelude {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * The settings of a configuration, built from its schema:
 *
 *     <app-config-form [form]="editor.form()" [onPatch]="patch" [onRemove]="remove"
 *       (showAdvancedChange)="editor.setShowAdvanced($event)" />
 *
 * The owner keeps the draft. `onPatch` gets only values that the schema allows; everything else
 * stays in its field with a message.
 */
@Component({
  selector: "app-config-form",
  imports: [ConfigSection, InlineAlert, SettingsEmpty, SettingsPage, TranslatePipe],
  template: `
    @if (!schema()) {
      <div class="config-form__message">{{ "configForm.schemaUnavailable" | t }}</div>
    } @else if (!isObject()) {
      <app-inline-alert tone="danger">{{ "configForm.unsupportedSchema" | t }}</app-inline-alert>
    } @else if (visibleSections().length > 0) {
      <app-settings-page [busy]="sections.pending()">
        @for (section of sections.items(); track section.id) {
          <section
            appConfigSection
            [section]="section"
            [form]="form()"
            [unsupported]="unsupported()"
            [criteria]="criteria()"
            [actions]="actions()?.template"
            [prelude]="prelude()?.template"
            [onPatch]="onPatch()"
            [onRemove]="onRemove()"
            [onOpenRaw]="onOpenRaw()"
            [onToggleSensitivePath]="onToggleSensitivePath()"
            (showAdvancedChange)="showAdvancedChange.emit($event)"
          ></section>
        }
      </app-settings-page>
    } @else if (!form().embedded || form().searchQuery) {
      <app-settings-page>
        <app-settings-empty
          [message]="
            form().searchQuery
              ? ('configForm.noSettingsMatch' | t: { query: form().searchQuery ?? '' })
              : ('configForm.noSettingsInSection' | t)
          "
        />
      </app-settings-page>
    }
  `,
  styleUrl: "./styles/form.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigForm {
  readonly form = input.required<ConfigFormData>();
  readonly onPatch = input.required<ConfigNodeRenderParams["onPatch"]>();
  /** Removes a value. Without it `onPatch` gets `undefined`. */
  readonly onRemove = input<ConfigNodeRenderParams["onRemove"]>();
  readonly onOpenRaw = input<() => void>();
  readonly onToggleSensitivePath = input<ConfigNodeRenderParams["onToggleSensitivePath"]>();
  readonly showAdvancedChange = output<boolean>();

  protected readonly actions = contentChild(ConfigFormActions);
  protected readonly prelude = contentChild(ConfigFormPrelude);

  protected readonly schema = computed(() => this.form().schema);
  private readonly hints = computed(() => this.form().uiHints);
  private readonly activeSection = computed(() => this.form().activeSection);
  private readonly activeSubsection = computed(() => this.form().activeSubsection);
  private readonly searchQuery = computed(() => this.form().searchQuery);
  private readonly unsupportedPaths = computed(() => this.form().unsupportedPaths);
  protected readonly unsupported = computed(() => new Set(this.unsupportedPaths() ?? []));
  protected readonly criteria = computed(() => {
    const query = this.searchQuery();
    return query ? parseConfigSearchQuery(query) : undefined;
  });
  protected readonly isObject = computed(() => {
    const schema = this.schema();
    return Boolean(schema && schemaType(schema) === "object" && schema.properties);
  });

  private readonly allSections = computed((): ConfigFormSection[] => {
    const properties = this.isObject() ? this.schema()?.properties : undefined;
    if (!properties) return [];
    const hints = this.hints();
    const activeSection = this.activeSection();
    const activeSubsection = this.activeSubsection();
    if (activeSection && activeSubsection) {
      const parent = properties[activeSection];
      const node =
        parent && schemaType(parent) === "object"
          ? parent.properties?.[activeSubsection]
          : undefined;
      if (node) {
        const path = [activeSection, activeSubsection];
        return [{ id: `config-section-${path.join("-")}`, node, path }];
      }
    }
    const order = (key: string) => hintForPath([key], hints)?.order ?? 50;
    return Object.entries(properties)
      .filter(([key]) => !activeSection || key === activeSection)
      .toSorted(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
      .map(([key, node]) => ({ id: `config-section-${key}`, node, path: [key] }));
  });
  protected readonly visibleSections = computed((): readonly ConfigFormSection[] => {
    const all = this.allSections();
    const criteria = this.criteria();
    const properties = this.schema()?.properties;
    if (!criteria || !properties) return all;
    getLocale();
    const { uiHints: hints, value } = this.form();
    return all.filter(({ path: [key = ""] }) => {
      const schema = properties[key];
      return (
        schema !== undefined &&
        matchesConfigSectionSearch({
          key,
          schema,
          value: value?.[key],
          hints,
          criteria,
          label: SECTION_META[key]?.label,
          description: SECTION_META[key]?.description,
        })
      );
    });
  });
  protected readonly sections = progressiveList(this.visibleSections, {
    initial: 0,
    batch: 7,
    enabled: () => this.form().progressive === true,
  });
}
