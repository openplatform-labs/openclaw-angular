import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { configFieldId } from "@ui/components/config-form.shared.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigMap } from "../../../shared/config-form/config-map";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { createPluginSettingsSections } from "../state/settings-editor";
import type { PluginSettingsField } from "../state/settings-types";
import { type AskAboutSetting, PluginSettingRow, type ResolveCredential } from "./setting-row";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginPermissionFields = { fields: PluginSettingsField[]; loading: boolean };

/** Settings below each other, or a skeleton until the first of them is known. */
@Component({
  selector: "app-plugin-setting-fields",
  imports: [PluginSettingRow, SettingsSkeleton],
  template: `
    @for (field of fields(); track key(field)) {
      <app-plugin-setting-row
        [field]="field"
        [ask]="ask()"
        [resolveCredential]="resolveCredential()"
      />
    } @empty {
      @if (loading()) {
        <app-settings-skeleton [rows]="3" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingFields {
  readonly fields = input.required<readonly PluginSettingsField[]>();
  readonly loading = input(false);
  readonly ask = input<AskAboutSetting>();
  readonly resolveCredential = input<ResolveCredential>();

  protected key(field: PluginSettingsField): string {
    return JSON.stringify(field.path);
  }
}

/** The settings of a plugin by group, with a table of contents when it has groups. */
@Component({
  selector: "openclaw-plugin-settings-groups",
  imports: [ConfigMap, PluginSettingFields, SettingsEmpty, TranslatePipe],
  template: `
    <div class="plugin-editor__layout">
      @if (sections.links().length) {
        <nav class="plugin-editor__nav" [attr.aria-label]="'pluginsPage.editor.navigation' | t">
          @for (link of sections.links(); track link.id) {
            <a [href]="'#' + sectionId(link.id)" (click)="jump($event, link.id)">{{
              link.title
            }}</a>
          }
        </nav>
      }
      <div class="plugin-editor__sections">
        @for (section of sections.sections(); track section.id) {
          <section class="plugin-editor__section" tabindex="-1" [id]="sectionId(section.id)">
            @if (section.title) {
              <h2>{{ section.title }}</h2>
            }
            <div class="plugin-editor__group">
              <app-plugin-setting-fields
                [fields]="section.fields"
                [ask]="ask()"
                [resolveCredential]="resolveCredential()"
              />
            </div>
          </section>
        }
        @if (sections.additional(); as additional) {
          <section class="plugin-editor__section">
            <div class="plugin-editor__group"><app-config-map [params]="additional" /></div>
          </section>
        }
        @if (permissions(); as permissions) {
          <section
            class="plugin-editor__section"
            tabindex="-1"
            [id]="sectionId('__permissions')"
            [attr.aria-busy]="permissions.loading ? 'true' : null"
          >
            <h2>{{ "pluginsPage.editor.permissions" | t }}</h2>
            <div class="plugin-editor__group">
              <app-plugin-setting-fields
                [fields]="permissions.fields"
                [loading]="permissions.loading"
                [ask]="ask()"
                [resolveCredential]="resolveCredential()"
              />
            </div>
          </section>
        }
        @if (sections.emptyText(); as text) {
          <app-settings-empty live [message]="text" />
        }
      </div>
    </div>
  `,
  styleUrl: "./styles/settings-editor.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsGroups {
  readonly params = input.required<ConfigNodeRenderParams>();
  readonly query = input("");
  readonly permissions = input<PluginPermissionFields | null>(null);
  readonly permissionsKnown = input(true);
  readonly ask = input<AskAboutSetting>();
  readonly resolveCredential = input<ResolveCredential>();

  private readonly document = inject(DOCUMENT);
  protected readonly sections = createPluginSettingsSections({
    params: this.params,
    query: this.query,
    permissions: this.permissions,
    permissionsKnown: this.permissionsKnown,
  });
  private readonly path = computed(() => this.params().path);

  protected sectionId(id: string): string {
    return configFieldId([...this.path(), id], "section");
  }

  /** The address stays: it belongs to the router. */
  protected jump(event: MouseEvent, id: string): void {
    event.preventDefault();
    const target = this.document.getElementById(this.sectionId(id));
    target?.scrollIntoView({ block: "start", behavior: resolveScrollBehavior() });
    target?.focus({ preventScroll: true });
  }
}
