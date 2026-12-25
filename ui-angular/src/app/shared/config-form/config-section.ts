import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  type TemplateRef,
  ViewEncapsulation,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ConfigUiHints } from "@ui/api/types.ts";
import { SECTION_META } from "@ui/components/config-form.meta.ts";
import { collectLiftedHelp } from "@ui/components/config-form.node.collection.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { ConfigSearchCriteria } from "@ui/components/config-form.search.ts";
import {
  hintForPath,
  humanize,
  type JsonSchema,
  localizedHintForPath,
} from "@ui/components/config-form.shared.ts";
import { splitConfigSchemaByTier } from "@ui/components/config-form.tiers.ts";
import type { ConfigSecretFields } from "@ui/lib/config/config-secret-fields.ts";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { LearnMoreLink } from "../settings-kit/links";
import { SettingsSectionHeader } from "../settings-kit/settings-section";
import { SettingsSectionHelp } from "../settings-kit/settings-section-help";
import { ConfigTierGroups } from "./config-tier-groups";

/** What a form shows. The configuration editor builds one. */
export interface ConfigFormData {
  /** Null while there is none: the form says so. */
  readonly schema: JsonSchema | null;
  readonly uiHints: ConfigUiHints;
  readonly value: Record<string, unknown> | null;
  readonly disabled?: boolean;
  /** Another form stands beside this one, so an empty one says nothing. */
  readonly embedded?: boolean;
  /** Renders long forms step by step. */
  readonly progressive?: boolean;
  readonly rawAvailable?: boolean;
  /** Headings around the form, which it does not repeat. */
  readonly repeatedHeadings?: readonly (string | undefined)[];
  readonly unsupportedPaths?: readonly string[];
  readonly searchQuery?: string;
  readonly activeSection?: string | null;
  readonly activeSubsection?: string | null;
  readonly showAdvanced?: boolean;
  /** Shows the advanced settings of this section, for a link to one of them. */
  readonly forceAdvancedSection?: string | null;
  readonly canHideAdvanced?: boolean;
  readonly showSectionDocs?: boolean;
  readonly sectionTitle?: string;
  /** Sections with a heading of their own that show all their settings in one card. */
  readonly curatedSections?: Readonly<Record<string, CuratedConfigSection>>;
  readonly secretFields?: ConfigSecretFields;
  /** Shows the values of secrets that the browser has. */
  readonly revealSensitive?: boolean;
  /** Covers secrets while they are typed, instead of locking the ones that are set. */
  readonly maskSensitive?: boolean;
  readonly isSensitivePathRevealed?: (path: Array<string | number>) => boolean;
}

export interface CuratedConfigSection {
  readonly label: string;
  /** A short text beside a closed group, for example how many of its settings are changed. */
  readonly summarizeObject?: (path: Array<string | number>, value: unknown) => string | null;
}

export interface ConfigFormSection {
  readonly id: string;
  readonly node: JsonSchema;
  readonly path: readonly string[];
}

/** One top-level part of the configuration, with its heading, its help and its two groups. */
@Component({
  selector: "section[appConfigSection]",
  imports: [
    ConfigTierGroups,
    LearnMoreLink,
    NgTemplateOutlet,
    SettingsSectionHeader,
    SettingsSectionHelp,
  ],
  template: `
    <app-settings-section-header [heading]="heading()" [description]="description()">
      <ng-container ngProjectAs="[data-section-action]" [ngTemplateOutlet]="actions() ?? null" />
      @if (docsUrl() || liftedHelp().length > 0) {
        <app-settings-section-help data-section-action [section]="meta().label">
          @if (meta().description) {
            <p>{{ meta().description }}</p>
          }
          @for (text of liftedHelp(); track text) {
            <p>{{ text }}</p>
          }
          @if (docsUrl(); as url) {
            <app-learn-more-link [url]="url" />
          }
        </app-settings-section-help>
      }
    </app-settings-section-header>
    <app-config-tier-groups
      [params]="params()"
      [tiers]="tiers()"
      [flat]="curated() !== undefined"
      [revealAdvanced]="form().showAdvanced === true || revealsTarget()"
      [hideable]="hideable()"
      (revealAdvancedChange)="showAdvancedChange.emit($event)"
    >
      <ng-container ngProjectAs="[data-tier-prelude]" [ngTemplateOutlet]="prelude() ?? null" />
    </app-config-tier-groups>
  `,
  styleUrl: "../settings-kit/styles/section.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "settings-section",
    "[id]": "section().id",
    "[attr.aria-label]": "repeatsHeading() ? meta().label : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigSection {
  readonly section = input.required<ConfigFormSection>();
  readonly form = input.required<ConfigFormData>();
  readonly unsupported = input.required<Set<string>>();
  readonly criteria = input<ConfigSearchCriteria>();
  /** Buttons beside the heading. */
  readonly actions = input<TemplateRef<unknown>>();
  /** Rows above the common settings. */
  readonly prelude = input<TemplateRef<unknown>>();
  readonly onPatch = input.required<ConfigNodeRenderParams["onPatch"]>();
  readonly onRemove = input<ConfigNodeRenderParams["onRemove"]>();
  readonly onOpenRaw = input<() => void>();
  readonly onToggleSensitivePath = input<ConfigNodeRenderParams["onToggleSensitivePath"]>();
  readonly showAdvancedChange = output<boolean>();

  private readonly hints = computed(() => this.form().uiHints);
  private readonly path = computed(() => [...this.section().path]);
  private readonly topLevelKey = computed(() => this.path()[0] ?? "");
  protected readonly curated = computed(() => this.form().curatedSections?.[this.topLevelKey()]);
  protected readonly meta = computed(() => {
    getLocale();
    const { sectionTitle } = this.form();
    if (sectionTitle) return { label: sectionTitle, description: "" };
    const { node } = this.section();
    const path = this.path();
    const key = path.at(-1) ?? "";
    const hint = localizedHintForPath(path, this.hints());
    const known = path.length === 1 ? SECTION_META[key] : undefined;
    const fallback =
      path.length === 1
        ? key.charAt(0).toUpperCase() + key.slice(1)
        : (node.title ?? humanize(key));
    return {
      label: known?.label ?? hint?.label ?? fallback,
      description: known?.description ?? hint?.help ?? node.description ?? "",
    };
  });
  protected readonly tiers = computed(() =>
    splitConfigSchemaByTier({
      schema: this.section().node,
      path: this.path(),
      hints: this.hints(),
    }),
  );
  /** Help of groups that have no line of their own in the form. */
  protected readonly liftedHelp = computed(() => {
    getLocale();
    const { advanced, common } = this.tiers();
    const texts = [common, advanced].flatMap((tier) =>
      tier ? collectLiftedHelp(tier, this.path(), this.hints()) : [],
    );
    return [...new Set(texts)];
  });
  protected readonly docsUrl = computed(() =>
    this.form().showSectionDocs === false
      ? undefined
      : hintForPath([this.topLevelKey()], this.hints())?.docsUrl,
  );
  private readonly contextLabel = computed(() => this.curated()?.label ?? this.meta().label);
  protected readonly repeatsHeading = computed(() => {
    const heading = this.contextLabel().toLowerCase();
    return (this.form().repeatedHeadings ?? []).some((name) =>
      `${name?.toLowerCase()} `.startsWith(`${heading} `),
    );
  });
  protected readonly heading = computed(() => (this.repeatsHeading() ? "" : this.contextLabel()));
  /** The help popover starts with the description. */
  protected readonly description = computed(() =>
    !this.curated() && (this.repeatsHeading() || !this.docsUrl()) ? this.meta().description : "",
  );
  /** Someone came for a certain setting, so nothing that could be it stays closed. */
  protected readonly revealsTarget = computed(() => {
    const { forceAdvancedSection, searchQuery } = this.form();
    return forceAdvancedSection === this.topLevelKey() || Boolean(searchQuery);
  });
  protected readonly hideable = computed(() => {
    const { canHideAdvanced, showAdvanced } = this.form();
    return showAdvanced === true && canHideAdvanced !== false && !this.revealsTarget();
  });
  private readonly value = computed(() =>
    this.path().reduce<unknown>(
      (current, key) => asNullableRecord(current)?.[key],
      this.form().value,
    ),
  );
  protected readonly params = computed((): ConfigNodeRenderParams => {
    const form = this.form();
    const curated = this.curated();
    return {
      schema: this.section().node,
      value: this.value(),
      path: this.path(),
      hints: form.uiHints,
      rawAvailable: form.rawAvailable ?? true,
      onOpenRaw: this.onOpenRaw(),
      unsupported: this.unsupported(),
      disabled: form.disabled ?? false,
      showLabel: false,
      showHeaderMeta: true,
      contextLabel: this.contextLabel(),
      sectionRoot: true,
      collapseObjects: curated ? !this.revealsTarget() : this.revealsTarget() ? false : undefined,
      progressive: form.progressive,
      summarizeObject: curated?.summarizeObject,
      searchCriteria: this.criteria(),
      revealSensitive: form.revealSensitive ?? false,
      maskSensitive: form.maskSensitive,
      isSensitivePathRevealed: form.isSensitivePathRevealed,
      onToggleSensitivePath: this.onToggleSensitivePath(),
      secretFields: form.secretFields,
      onPatch: this.onPatch(),
      onRemove: this.onRemove(),
    };
  });
}
