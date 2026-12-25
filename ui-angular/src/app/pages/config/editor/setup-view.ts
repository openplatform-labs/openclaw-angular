import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { ConfigNode } from "../../../shared/config-form/config-node";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import type { ConfigEditor } from "./config-editor";
import type { SetupSection } from "./setup-section";

/** What the first setup asked, and when it ran. */
@Component({
  selector: "app-config-setup",
  imports: [ConfigNode, SettingsDisclosure, SettingsPage, SettingsRow],
  template: `
    @let section = setup();
    <app-settings-page>
      <app-settings-disclosure
        setting="advanced.setupWizard"
        class="config-advanced-disclosure"
        [detailsId]="section.id"
        [label]="section.title"
        [description]="section.description"
        [open]="section.open"
      >
        @for (field of fields(); track field.path[1]) {
          <app-config-node [params]="field" />
        }
        @for (entry of section.history; track entry.title) {
          <app-settings-row info [label]="entry.title" [description]="entry.value" />
        }
      </app-settings-disclosure>
    </app-settings-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupView {
  readonly editor = input.required<ConfigEditor>();
  readonly setup = input.required<SetupSection>();

  protected readonly fields = computed(() => {
    const { disabled, fields } = this.setup();
    const { patch, remove, form } = this.editor();
    return fields.map(({ path, schema, value }): ConfigNodeRenderParams => ({
      schema,
      value,
      path: [...path],
      hints: form().uiHints,
      unsupported: new Set(),
      disabled,
      onPatch: patch,
      onRemove: remove,
    }));
  });
}
