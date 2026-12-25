import { computed, Directive, inject, input, type Signal } from "@angular/core";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import type { ConfigSettingPath } from "@ui/lib/config-setting-id.ts";
import type { PluginSettingId } from "@ui/plugins/plugin-setting-id.ts";
import { flag } from "../carbon/carbon-element";

/** Names a row for the settings search and for links with a hash. */
export type SettingIdentifier = ControlUiSettingId | ConfigSettingPath | PluginSettingId;
export type SettingsRowStatus = "saving" | "saved";

/** What every kind of row takes. */
@Directive()
export abstract class SettingsRowInputs {
  /** Becomes the id of the row, so that search and `#hash` links find it. */
  readonly setting = input<SettingIdentifier>();
  /** Marks a row that only shows something, for the inventory of settings. */
  readonly info = input(false, { transform: flag });
  /** Markup goes into the row instead, as `<span data-row-label>` and `<span data-row-description>`. */
  readonly label = input("");
  readonly description = input<string | null>();
  /** A mark after the label. `saving` also refuses changes. It never moves anything. */
  readonly status = input<SettingsRowStatus | null>();
  /** Takes changes while it is saving too, for an owner that lets the newest one count. */
  readonly editableWhileSaving = input(false, { transform: flag });
  /**
   * Shown in place of the description. Bind `null` while there is no error: a row without a
   * description then keeps a line free, and the message moves nothing.
   */
  readonly error = input<string | null>();
  /** The reason why the setting cannot be changed here, or `true` without one. */
  readonly readOnly = input<string | boolean | null>();
  /** Marks a setting that differs from what is stored or from the default. Says so in words. */
  readonly modified = input<string | null>();
  /** Shows the value less strongly, because it is the default and nobody chose it. */
  readonly usingDefault = input(false, { transform: flag });

  /** Being saved, so that no change is taken now. */
  readonly heldBySaving = computed(() => this.status() === "saving" && !this.editableWhileSaving());
}

/** The row is its own host element, because pages and links look for `.settings-row` with an id. */
@Directive({
  host: {
    class: "settings-row",
    "[attr.id]": "setting()",
    "[attr.data-settings-info]": 'info() ? "" : null',
  },
})
export abstract class SettingsRowHost extends SettingsRowInputs {}

/** What a control takes from the row around it, unless its own inputs say something else. */
export function rowControl(own: {
  readonly label: Signal<string | undefined>;
  readonly saving?: Signal<boolean>;
}): {
  readonly name: Signal<string>;
  readonly saving: Signal<boolean>;
  readonly readOnly: Signal<boolean>;
} {
  const row = inject(SettingsRowInputs, { optional: true });
  return {
    name: computed(() => own.label() ?? row?.label() ?? ""),
    saving: computed(() => Boolean(own.saving?.() || row?.heldBySaving())),
    readOnly: computed(() => Boolean(row?.readOnly())),
  };
}
