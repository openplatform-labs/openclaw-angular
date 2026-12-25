import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import type { PluginToolPreview } from "../state/plugin-preview";

registerEnglishCatalog(registerPluginManagementEnglish);

/** What a tool does and which inputs it takes. */
@Component({
  selector: "app-plugin-tool-dialog",
  imports: [DialogHeader, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      class="plugin-tool-dialog"
      width="760px"
      [label]="tool().label"
      (modalCancel)="closed.emit()"
    >
      <article class="oc-dialog plugin-tool-preview">
        <openclaw-dialog-header [title]="tool().label" (closeRequest)="closed.emit()">
          @if (tool().label !== tool().id) {
            <code dialogDescription>{{ tool().id }}</code>
          }
        </openclaw-dialog-header>
        <div class="oc-dialog__body" tabindex="0">
          @if (tool().parameters?.length) {
            <section>
              <h3>{{ "pluginsPage.detailToolInputs" | t }}</h3>
              <dl>
                @for (parameter of tool().parameters; track parameter.name) {
                  <div>
                    <dt>
                      <code>{{ parameter.name }}</code>
                      <span>{{
                        (parameter.required
                          ? "pluginsPage.detailRequired"
                          : "pluginsPage.detailOptional"
                        ) | t
                      }}</span>
                      @if (parameter.type) {
                        <span>{{ parameter.type }}</span>
                      }
                    </dt>
                    @if (parameter.description) {
                      <dd>{{ parameter.description }}</dd>
                    }
                  </div>
                }
              </dl>
            </section>
          }
          @if (tool().description?.trim()) {
            <p>{{ tool().description }}</p>
          }
        </div>
      </article>
    </openclaw-modal-dialog>
  `,
  styles: `
    h3 {
      margin: 0 0 12px;
      font-size: var(--control-ui-text-md);
    }

    dl {
      display: grid;
      gap: 12px;
      margin: 0;
    }

    dt {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: baseline;

      > span {
        color: var(--muted);
        font-size: var(--control-ui-text-sm);
      }
    }

    dd {
      margin: 6px 0 0;
      color: var(--muted);
      line-height: 1.5;
    }

    code {
      font-family: var(--mono);
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
      line-height: 1.6;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginToolDialog {
  readonly tool = input.required<PluginToolPreview>();
  readonly closed = output();
}
