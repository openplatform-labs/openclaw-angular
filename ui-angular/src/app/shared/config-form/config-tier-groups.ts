import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { splitConfigSchemaByTier } from "@ui/components/config-form.tiers.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { configSettingId, isConfigSettingWithin } from "@ui/lib/config-setting-id.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { SettingsDisclosure } from "../settings-kit/settings-disclosure";
import { ConfigNode } from "./config-node";

registerEnglishCatalog(registerSettingsEnglish);

/**
 * The common settings of an object in a card, and the advanced ones behind "Advanced settings":
 *
 *     <app-config-tier-groups [params]="params()" [(revealAdvanced)]="advanced">
 *       <app-settings-row data-tier-prelude … />
 *     </app-config-tier-groups>
 *
 * `[data-tier-prelude]` stands above the common settings, in the same card.
 */
@Component({
  selector: "app-config-tier-groups",
  imports: [ConfigNode, SettingsDisclosure, TranslatePipe],
  template: `
    <div class="settings-group">
      <ng-content select="[data-tier-prelude]" />
      @if (common(); as params) {
        <app-config-node [params]="params" />
      }
      @if (flat() && advanced(); as params) {
        <app-config-node [params]="params" />
      }
    </div>
    @if (!flat() && advanced(); as params) {
      <app-settings-disclosure
        info
        class="config-advanced-disclosure"
        [label]="'configForm.advancedSettings' | t"
        [open]="revealed()"
        (openChange)="toggle($event)"
      >
        @if (revealed()) {
          <app-config-node [params]="params" />
        }
      </app-settings-disclosure>
    }
  `,
  styleUrls: ["../settings-kit/styles/section.css", "./styles/form.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "config-tier-groups" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigTierGroups {
  /** For the whole object. Each group gets the part of the schema that belongs to it. */
  readonly params = input.required<ConfigNodeRenderParams>();
  /** What differs for one of the groups, for example an owner that changes only its fields. */
  readonly tierParams = input<(tier: JsonSchema) => Partial<ConfigNodeRenderParams>>();
  /** The groups, when the caller has split the schema already. */
  readonly tiers = input<ReturnType<typeof splitConfigSchemaByTier>>();
  /** The id of a setting that a link points to. Opens the advanced settings when it is there. */
  readonly linkedSetting = input<string | null>();
  readonly revealAdvanced = input(false, { transform: flag });
  /** False keeps the advanced settings open. */
  readonly hideable = input(true, { transform: flag });
  /** Shows everything in one card. */
  readonly flat = input(false, { transform: flag });
  readonly revealAdvancedChange = output<boolean>();

  private readonly disclosure = viewChild(SettingsDisclosure);
  private readonly schema = computed(() => this.params().schema);
  private readonly hints = computed(() => this.params().hints);
  private readonly path = computed(() => this.params().path, {
    equal: (previous, next) =>
      previous.length === next.length &&
      previous.every((segment, index) => segment === next[index]),
  });
  private readonly split = computed(
    () =>
      this.tiers() ??
      splitConfigSchemaByTier({
        schema: this.schema(),
        path: this.path().map(String),
        hints: this.hints(),
      }),
  );
  protected readonly common = computed(() => this.paramsFor(this.split().common));
  protected readonly advanced = computed(() => this.paramsFor(this.split().advanced));

  private readonly linkedAdvanced = computed(() => {
    const target = this.linkedSetting();
    const advanced = Object.keys(this.split().advanced?.properties ?? {});
    return target &&
      advanced.some((key) => isConfigSettingWithin(target, configSettingId([...this.path(), key])))
      ? target
      : undefined;
  });
  /** A link opens the group here only. The choice of the owner stays as it is. */
  private readonly openForLink = linkedSignal<string | undefined, boolean | undefined>({
    source: this.linkedAdvanced,
    computation: (target) => (target ? true : undefined),
  });
  protected readonly revealed = computed(() => this.openForLink() ?? this.revealAdvanced());

  protected toggle(open: boolean): void {
    if (open === this.revealed()) return;
    if (this.openForLink() !== undefined) this.openForLink.set(open);
    else if (open || this.hideable()) this.revealAdvancedChange.emit(open);
    else this.disclosure()?.reopen();
  }

  private paramsFor(tier: JsonSchema | null): ConfigNodeRenderParams | null {
    return tier && { ...this.params(), schema: tier, ...this.tierParams()?.(tier) };
  }
}
