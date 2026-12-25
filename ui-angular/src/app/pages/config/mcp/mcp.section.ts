import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { registerMcpManagementEnglish } from "@ui/i18n/locales/en-mcp-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { CopyButton } from "../../../shared/ui/copy-button";
import { ConfigEditorPrelude, ConfigEditorView } from "../editor/config-editor-view";
import { ConfigPageService } from "../shell/config-page.service";
import { McpServersCard } from "./mcp-servers-card";

registerEnglishCatalog(registerMcpManagementEnglish);

/** The MCP servers, the settings that they share, and the commands for a terminal. */
@Component({
  selector: "app-mcp-section",
  imports: [
    ConfigEditorPrelude,
    ConfigEditorView,
    CopyButton,
    McpServersCard,
    SettingsDisclosure,
    SettingsPage,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    <section class="mcp-page">
      <app-settings-page>
        <openclaw-mcp-servers-card
          [linkedSetting]="page.view.linkedSetting()"
          [config]="page.state.configProps()"
        />
      </app-settings-page>
      <app-config-editor [editor]="page.editor">
        <ng-template appConfigEditorPrelude>
          @let apps = page.view.mcpApps();
          <app-settings-toggle-row
            [setting]="apps.setting"
            [label]="apps.title"
            [description]="apps.description"
            [checked]="apps.checked"
            [disabled]="apps.disabled"
            (checkedChange)="apps.change($event)"
          />
        </ng-template>
      </app-config-editor>
      <app-settings-page>
        <app-settings-disclosure
          class="mcp-page__commands"
          setting="mcpPage.operatorCommands"
          [label]="'mcpPage.operatorCommands' | t"
          [description]="'mcpPage.operatorCommandsHint' | t"
        >
          @for (command of commands; track command) {
            <div class="settings-row mcp-command" data-settings-info>
              <code>{{ command }}</code>
              <app-copy-button bare [text]="command" [label]="'common.copy' | t" />
            </div>
          }
        </app-settings-disclosure>
      </app-settings-page>
    </section>
  `,
  styleUrl: "./mcp-page.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpSection {
  protected readonly page = inject(ConfigPageService);
  protected readonly commands = [
    "openclaw mcp status --verbose",
    "openclaw mcp doctor --probe",
    "openclaw mcp reload",
  ];
}
