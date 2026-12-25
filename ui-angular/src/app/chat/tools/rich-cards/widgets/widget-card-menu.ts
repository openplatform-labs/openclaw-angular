import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import { registerChatToolWidgetsEnglish } from "@ui/i18n/locales/en-chat-tool-widgets.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../../../shared/floating/menu";
import { MenuTrigger } from "../../../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerChatToolWidgetsEnglish);

export type WidgetAction = "copy" | "download" | "raw-details";
export type WidgetRawDetailsLabel =
  "chat.toolCards.hideRawDetails" | "chat.toolCards.showRawDetails";

const isWidgetAction = (id: string): id is WidgetAction =>
  id === "copy" || id === "download" || id === "raw-details";

/** The further actions of a widget. Port of ui/src/pages/chat/components/widget-card-menu.tsx. */
@Component({
  selector: "app-widget-card-menu",
  imports: [IconButton, Menu, MenuTrigger, TranslatePipe],
  template: `
    <span class="chat-tool-card__widget-actions">
      <button
        appIconButton
        class="chat-tool-card__widget-actions-trigger"
        [icon]="more"
        [label]="'chat.toolCards.widgetActions' | t"
        [appMenuTrigger]="menu"
      ></button>
      <app-menu
        #menu
        transient
        panelClass="chat-tool-card__widget-actions-panel"
        placement="bottom-end"
        [label]="'chat.toolCards.widgetActions' | t"
        [items]="items()"
        (itemSelect)="select($event.detail.id)"
      />
    </span>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WidgetCardMenu {
  readonly canExportImage = input.required<boolean>();
  readonly hasRawDetails = input.required<boolean>();
  /** A function, because its answer is the next label of the entry for the raw details. */
  readonly onAction = input.required<(value: WidgetAction) => WidgetRawDetailsLabel | void>();

  protected readonly more = iconFor("moreHorizontal");
  private readonly rawDetailsLabel = signal<WidgetRawDetailsLabel>("chat.toolCards.showRawDetails");
  protected readonly items = computed((): readonly MenuItem[] => [
    ...(this.canExportImage()
      ? [
          { id: "copy", label: t("chat.toolCards.copyAsImage"), icon: iconFor("copyImage") },
          {
            id: "download",
            label: t("chat.toolCards.downloadAsImage"),
            icon: iconFor("download"),
          },
        ]
      : []),
    ...(this.hasRawDetails()
      ? [
          {
            id: "raw-details",
            label: t(this.rawDetailsLabel()),
            icon: iconFor("fileText"),
          },
        ]
      : []),
  ]);

  protected select(id: string): void {
    if (isWidgetAction(id)) {
      const label = this.onAction()(id);
      if (label) {
        this.rawDetailsLabel.set(label);
      }
    }
  }
}
