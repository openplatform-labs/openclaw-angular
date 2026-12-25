import { ChangeDetectionStrategy, Component } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";

/** The outline of a conversation while the panel loads it, or waits for the chat of the page. */
@Component({
  selector: "app-assistant-panel-loading",
  template: `
    <div class="assistant-panel-loading__content" aria-hidden="true">
      <div class="assistant-panel-loading__messages">
        <div>
          <div class="assistant-panel-loading__lines"><span></span><span></span><span></span></div>
        </div>
        <div class="assistant-panel-loading__message--reply">
          <div class="assistant-panel-loading__lines"><span></span><span></span></div>
        </div>
        <div>
          <div class="assistant-panel-loading__lines"><span></span><span></span></div>
        </div>
      </div>
      <div class="assistant-panel-loading__composer"></div>
    </div>
  `,
  host: {
    class: "assistant-panel-loading",
    role: "status",
    "aria-live": "polite",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanelLoading {
  protected readonly label = () => t("common.loading");
}
