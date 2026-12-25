import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { Button } from "../../../../shared/ui/button";
import { PluginPublisher } from "../../../plugins/detail/publisher";
import type { createTemplatePluginView } from "../template-plugin";
import { TemplatePluginIcon } from "./plugin-parts";

registerEnglishCatalog(registerTemplatesEnglish);

/** What a plugin of a template does, and where to read more about it. */
@Component({
  selector: "app-template-plugin-dialog",
  imports: [
    Button,
    DialogHeader,
    ModalActions,
    ModalDialog,
    PluginPublisher,
    TemplatePluginIcon,
    TranslatePipe,
  ],
  template: `
    @if (listing(); as plugin) {
      <openclaw-modal-dialog width="560px" [label]="plugin.name" (modalCancel)="view().close()">
        <article class="oc-dialog template-plugin-preview">
          <openclaw-dialog-header (closeRequest)="view().close()">
            <span dialogTitle class="title">
              <span class="tile" aria-hidden="true">
                <app-template-plugin-icon [plugin]="plugin.presentation" />
              </span>
              {{ plugin.name }}
            </span>
            <app-plugin-publisher dialogDescription [publisher]="publisher()" />
          </openclaw-dialog-header>
          <div class="oc-dialog__body" [attr.aria-busy]="plugin.summary === null ? 'true' : null">
            {{ plugin.summary ?? ("common.loading" | t) }}
          </div>
          @if (plugin.href; as href) {
            <openclaw-modal-actions class="oc-dialog__footer">
              <a appButton target="_blank" rel="noopener noreferrer" [href]="href">{{
                "templatesCatalog.viewPlugin" | t
              }}</a>
            </openclaw-modal-actions>
          }
        </article>
      </openclaw-modal-dialog>
    }
  `,
  styleUrl: "./content-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplatePluginDialog {
  readonly view = input.required<ReturnType<typeof createTemplatePluginView>>();
  protected readonly listing = computed(() => this.view().listing());
  protected readonly publisher = computed(() => {
    const plugin = this.listing();
    return { handle: plugin?.handle, official: plugin?.official };
  });
}
