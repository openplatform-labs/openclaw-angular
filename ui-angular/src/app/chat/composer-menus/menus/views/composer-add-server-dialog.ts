import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type { AddMcpServerDialog } from "../../../../pages/chat/composer-state/capability/add-mcp-server";
import { McpServerDialog } from "../../../../pages/config/mcp/mcp-server-dialog";
import { SettingsSegmented } from "../../../../shared/settings-kit/settings-segmented";

registerEnglishCatalog(registerChatComposerMenuEnglish);

/**
 * Adds an MCP server for this session or for all of them, from the plus menu:
 *
 *     @let server = capabilities.dialogs().addServer;
 *     @if (server.open) {
 *       <app-composer-add-server-dialog [view]="server" />
 *     }
 *
 * Port of ui/src/pages/chat/components/chat-composer-add-server-dialog.tsx.
 */
@Component({
  selector: "app-composer-add-server-dialog",
  imports: [McpServerDialog, SettingsSegmented, TranslatePipe],
  template: `
    <app-mcp-server-dialog
      [heading]="'chat.composer.menu.addMcpServerTitle' | t"
      [description]="'chat.composer.menu.addMcpServerDescription' | t"
      [busy]="view().busy"
      [blockedReason]="view().submitBlockedReason"
      [error]="view().error"
      (add)="view().onSubmit($event)"
      (dismissed)="view().onCancel()"
    >
      <div class="scope">
        <span class="label" aria-hidden="true">{{ "chat.composer.menu.scopeLabel" | t }}</span>
        <app-settings-segmented
          [label]="'chat.composer.menu.scopeLabel' | t"
          [options]="scopes()"
          [value]="view().scope"
          [disabled]="view().busy || view().scopeBlockedReason !== null"
          [attr.title]="view().scopeBlockedReason"
          (valueChange)="view().onScopeChange($event)"
        />
        <!-- Keeps its place, so that the fields below do not move. -->
        <span class="hint" [class.hidden]="view().scope !== 'session'">{{
          "chat.composer.menu.scopeSessionHint" | t
        }}</span>
      </div>
    </app-mcp-server-dialog>
  `,
  styles: `
    .scope {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
    }

    .label {
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    .hint {
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      line-height: 1.45;
    }

    .hidden {
      visibility: hidden;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerAddServerDialog {
  readonly view = input.required<AddMcpServerDialog>();

  protected readonly scopes = computed(() => [
    { value: "session" as const, label: t("chat.composer.menu.scopeSession") },
    { value: "everywhere" as const, label: t("chat.composer.menu.scopeEverywhere") },
  ]);
}
