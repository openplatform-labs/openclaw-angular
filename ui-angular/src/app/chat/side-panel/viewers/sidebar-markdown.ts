import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { FileDownloadButton } from "../../media/previews";
import { useSessionPanelRailStyles } from "../files/side-file-styles";
import { DETAIL_PANEL } from "./detail-context";
import { FileSessionMenu } from "./file-action-menu";

registerEnglishCatalog(registerFilePreviewEnglish);

/** A message, a tool result or a file without its own reader, as rendered markdown or its source. */
@Component({
  selector: "section[appSidebarMarkdown]",
  imports: [
    Button,
    CopyButton,
    FileDownloadButton,
    FileSessionMenu,
    IconDirective,
    MarkdownView,
    TextOverflowDirective,
    Tooltip,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-markdown.html",
  host: { class: "sidebar-markdown-shell" },
  styleUrls: ["../../media/previews/styles/text-attachment.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMarkdown {
  readonly content = input.required<Extract<SidebarContent, { kind: "markdown" }>>({
    alias: "appSidebarMarkdown",
  });

  private readonly context = inject(DETAIL_PANEL);
  protected readonly panel = this.context.panel;
  protected readonly mobile = this.context.mobile;
  protected readonly icons = { eyebrow: iconData.scrollText, reveal: iconData.folder };
  protected readonly reveal = computed(() => this.context.props().onRevealInWorkspace ?? null);
  protected readonly direction = computed(() => detectTextDirection(this.content().content));

  constructor() {
    useSessionPanelRailStyles();
  }
}
