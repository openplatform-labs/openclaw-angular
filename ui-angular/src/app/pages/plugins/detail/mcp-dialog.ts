import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { IconButton } from "../../../shared/ui/icon-button";
import type { PluginMcpPreview } from "../state/plugin-preview";
import { PluginPreviewIdentity } from "./preview-identity";

registerEnglishCatalog(registerPluginManagementEnglish);

/** How an MCP server of the plugin is reached. An address with a secret in it arrives hidden. */
@Component({
  selector: "app-plugin-mcp-dialog",
  imports: [IconButton, ModalDialog, PluginPreviewIdentity, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      class="plugin-mcp-dialog"
      width="720px"
      [label]="title()"
      (modalCancel)="closed.emit()"
    >
      <article class="oc-dialog plugin-mcp-preview">
        <header class="oc-dialog__header">
          <app-plugin-preview-identity
            icon="server"
            [iconUrl]="server().app?.iconUrl"
            [title]="title()"
            [description]="server().app?.description"
          />
          <button
            appIconButton
            class="oc-dialog__close"
            [icon]="closeIcon"
            [size]="28"
            [label]="'common.close' | t"
            [tooltip]="false"
            (click)="closed.emit()"
          ></button>
        </header>
        <div class="oc-dialog__body">
          @if (fields().length) {
            <dl class="plugin-mcp-details">
              @for (field of fields(); track field.label) {
                <dt>{{ field.label | t }}</dt>
                <dd>{{ field.value }}</dd>
              }
            </dl>
          }
          @if (server().setup) {
            <p>{{ server().setup }}</p>
          }
          @if (!connection().length && !server().setup) {
            <p>{{ "pluginsPage.mcpDetails.unavailable" | t }}</p>
          }
        </div>
      </article>
    </openclaw-modal-dialog>
  `,
  styles: `
    .plugin-mcp-preview {
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
      color: var(--muted);
      line-height: 1.5;
    }

    dl {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
      gap: 8px 16px;
      margin: 0;
      line-height: 1.5;
    }

    dt {
      color: var(--muted);
    }

    dd {
      margin: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginMcpDialog {
  readonly server = input.required<PluginMcpPreview>();
  readonly closed = output();

  protected readonly closeIcon = close;
  protected readonly title = computed(() => this.server().app?.name.trim() || this.server().name);
  protected readonly connection = computed(() => {
    const { auth, endpointRedacted, scope, transport, url } = this.server();
    return [
      {
        label: "pluginsPage.mcpDetails.endpoint",
        value: endpointRedacted ? t("pluginsPage.mcpDetails.endpointRedacted") : url,
      },
      {
        label: "pluginsPage.mcpDetails.transport",
        value: transport && t(`pluginsPage.mcpDetails.transports.${transport}`),
      },
      {
        label: "pluginsPage.mcpDetails.authentication",
        value: auth && t(`pluginsPage.mcpDetails.auth.${auth}`),
      },
      { label: "pluginsPage.mcpDetails.scope", value: scope },
    ].filter(({ value }) => value);
  });
  protected readonly fields = computed(() => {
    const { name } = this.server();
    return this.title() === name
      ? this.connection()
      : [{ label: "pluginsPage.mcpDetails.appId", value: name }, ...this.connection()];
  });
}
