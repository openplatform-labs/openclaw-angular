import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { ChatPaneLayoutModel } from "./layout-model";

export type PanelHeaderLink = { readonly href: string; readonly label: string };

/** Opens what a panel shows on a page of its own. Source: chat-panel-header-actions.tsx. */
@Component({
  selector: "app-external-panel-link",
  imports: [IconDirective],
  template: `
    <a
      class="external-panel-link rail-header__action"
      target="_blank"
      rel="noopener"
      [href]="link().href"
      [attr.aria-label]="link().label"
      [attr.title]="link().label"
      ><svg [appIcon]="icon"></svg
    ></a>
  `,
  styleUrl: "./styles/external-panel-link.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExternalPanelLink {
  readonly link = input.required<PanelHeaderLink>();
  protected readonly icon = iconFor("externalLink");
}

/** The actions that a panel puts into the header of its area. */
@Component({
  selector: "app-chat-panel-header-actions",
  imports: [ExternalPanelLink],
  template: `
    @if (headerLink(); as link) {
      <app-external-panel-link [link]="link" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPanelHeaderActions {
  readonly headerLink = input<PanelHeaderLink>();
}

/** The same for the main and the side panel, at the end of a menu. */
@Component({
  selector: "app-chat-pane-layout-header-actions",
  imports: [ChatPanelHeaderActions],
  template: `
    @if (!omitMain()) {
      <app-chat-panel-header-actions [headerLink]="model().mainHeaderLink" />
    }
    @if (!omitSide()) {
      <app-chat-panel-header-actions [headerLink]="model().sideHeaderLink" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPaneLayoutHeaderActions {
  readonly model = input.required<Pick<ChatPaneLayoutModel, "mainHeaderLink" | "sideHeaderLink">>();
  readonly omitMain = input(false, { transform: booleanAttribute });
  readonly omitSide = input(false, { transform: booleanAttribute });
}
