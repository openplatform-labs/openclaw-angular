import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { iconFor } from "../../../shared/ui/icons";
import { ChatContextBreakdown } from "./chat-context-breakdown";
import { ContextCompactButton } from "./context-compact-button";
import type { ContextUsage } from "./context-usage";
import { QuotaMetrics } from "./quota-metrics";

/**
 * What the ring of the composer opens.
 *
 * Port of ui/src/pages/chat/components/chat-composer-context-panel.tsx.
 */
@Component({
  selector: "app-chat-composer-context-panel",
  imports: [
    ChatContextBreakdown,
    ContextCompactButton,
    IconDirective,
    MenuHeading,
    ProviderIcon,
    QuotaMetrics,
    TranslatePipe,
  ],
  templateUrl: "./chat-composer-context-panel.html",
  styleUrls: ["../../../shared/floating/styles/menu-heading.css", "./styles/context-popover.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "context-usage__popover",
    role: "region",
    "[style.display]": "'block'",
    "[attr.aria-label]": "usage().panel()?.label",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposerContextPanel {
  readonly usage = input.required<ContextUsage>();
  /** The person wants the breakdown beside the chat. */
  readonly openContext = output();

  protected readonly chevron = iconFor("chevronRight");
}
