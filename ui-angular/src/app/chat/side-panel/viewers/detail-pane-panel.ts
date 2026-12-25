import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import { REGISTER_PANEL_HOST } from "../region/panel-host";
import { ChatDetailSlot } from "./chat-detail-slot";

/** The "detail" panel of a chat pane. Source: DetailPanel in ui/src/pages/chat/chat-pane-embedded-view.tsx. */
@Component({
  selector: "app-detail-pane-panel",
  imports: [ChatDetailSlot],
  template: `
    @if (props(); as props) {
      <app-chat-detail-slot [props]="props" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailPanePanel {
  readonly data = input.required<PanePanelData>();

  private readonly registerPanelHost = inject(REGISTER_PANEL_HOST, { optional: true }) ?? undefined;
  private readonly presented = computed(() => {
    const presentation = this.data().detailPresentation;
    return typeof presentation === "boolean" ? presentation : presentation.isPresented();
  });
  protected readonly props = computed((): ChatDetailSlotProps | null => {
    const { detail, detailContent: content, detailPresented } = this.data();
    return content && this.presented()
      ? {
          ...detail,
          active: detailPresented.isPresented(),
          content,
          registerPanelHost: this.registerPanelHost,
        }
      : null;
  });
}
