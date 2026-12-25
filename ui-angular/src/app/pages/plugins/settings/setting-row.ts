import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import {
  configFieldId,
  hintForPath,
  pathKey,
  schemaType,
} from "@ui/components/config-form.shared.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigNode } from "../../../shared/config-form/config-node";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { PluginCredentialField } from "../credentials/credential-field";
import { canResetSetting, effectiveSettingValue, resetSetting } from "../state/settings-editor";
import type { PluginCredentialEditorProps, PluginSettingsField } from "../state/settings-types";

registerEnglishCatalog(registerPluginManagementEnglish);

export type AskAboutSetting = (field: PluginSettingsField) => void;
export type ResolveCredential = (
  field: PluginSettingsField,
) => PluginCredentialEditorProps | undefined;

/** A click on these does what they do, and does not switch the setting of the row. */
const CONTROLS =
  "button,a,input,select,textarea,label,summary,[contenteditable],app-checkbox,.plugin-editor__menu";

/** One setting of a plugin: what it is, its control, and a menu to reset it or to ask about it. */
@Component({
  selector: "app-plugin-setting-row",
  imports: [ConfigNode, IconButton, Menu, MenuTrigger, PluginCredentialField, TranslatePipe],
  template: `
    <div class="plugin-editor__menu">
      <button
        appIconButton
        class="oc-menu-trigger"
        [size]="28"
        [icon]="more"
        [label]="'pluginsPage.editor.actions' | t: { name: field().label }"
        [appMenuTrigger]="menu"
      ></button>
      <app-menu
        #menu
        placement="bottom-start"
        [label]="'pluginsPage.editor.actions' | t: { name: field().label }"
        [items]="actions()"
        (itemSelect)="run($event.detail.id)"
      />
    </div>
    <div class="plugin-editor__copy">
      <span class="plugin-editor__title">{{ field().label }}</span>
      @if (field().help; as help) {
        <p [id]="helpId()">{{ help }}</p>
      }
    </div>
    <div class="plugin-editor__control">
      @if (credential(); as credential) {
        <openclaw-plugin-credential-editor [credential]="credential" />
      } @else {
        <app-config-node [params]="node()" />
      }
    </div>
  `,
  styleUrls: ["./styles/setting-row.css", "./styles/setting-control.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-editor__row",
    "[class.plugin-editor__row--switch]": "isBoolean() && !field().disabled",
    "[attr.data-setting]": "setting()",
    "(click)": "toggle($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingRow {
  readonly field = input.required<PluginSettingsField>();
  /** Undefined while the assistant cannot answer. */
  readonly ask = input<AskAboutSetting>();
  readonly resolveCredential = input<ResolveCredential>();

  protected readonly more = iconFor("moreHorizontal");
  protected readonly setting = computed(() => {
    const { path } = this.field();
    return path.slice(path[3] === "config" ? 4 : 3).join(".");
  });
  protected readonly helpId = computed(() => configFieldId(this.field().path, "plugin-help"));
  protected readonly isBoolean = computed(() => {
    const { hints, path, schema } = this.field();
    return (
      !hintForPath(path, hints)?.placeholder &&
      schemaType(schema) === "boolean" &&
      !schema.enum &&
      !schema.anyOf &&
      !schema.oneOf
    );
  });
  private readonly shown = computed((): PluginSettingsField => {
    const field = this.field();
    return {
      ...field,
      value: field.value === undefined ? field.effectiveValue : field.value,
      descriptionId: field.help ? this.helpId() : undefined,
    };
  });
  protected readonly credential = computed(() => this.resolveCredential()?.(this.shown()));
  protected readonly node = computed((): ConfigNodeRenderParams => {
    const shown = this.shown();
    const { hints, label, path } = shown;
    return {
      ...shown,
      showLabel: false,
      hints: { ...hints, [pathKey(path)]: { ...hintForPath(path, hints), label } },
    };
  });
  protected readonly actions = computed((): MenuItem[] => [
    {
      id: "reset",
      label: t("pluginsPage.editor.reset"),
      disabled: !canResetSetting(this.field()),
    },
    ...(this.ask() ? [{ id: "ask", label: t("pluginsPage.editor.ask") }] : []),
  ]);

  protected run(action: string): void {
    const field = this.field();
    if (action === "reset") {
      resetSetting(field);
    } else if (action === "ask") {
      this.ask()?.({ ...field, value: effectiveSettingValue(field) });
    }
  }

  /** The whole row switches a setting that is on or off, except while its text is being selected. */
  protected toggle({ target }: MouseEvent): void {
    const field = this.field();
    if (
      this.isBoolean() &&
      !field.disabled &&
      !getSelection()?.toString() &&
      target instanceof Element &&
      !target.closest(CONTROLS)
    ) {
      field.onPatch(field.path, !effectiveSettingValue(field));
    }
  }
}
