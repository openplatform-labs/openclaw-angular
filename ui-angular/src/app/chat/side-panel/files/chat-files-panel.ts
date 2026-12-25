import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { isQuestionThumbnail } from "@openclaw/gateway-protocol/question-media";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelHeader } from "../../../shared/panel/panel-header";
import { PanelDivider } from "../../../shared/panel/resizable-divider";
import {
  PanelNewControl,
  type PanelTab,
  PanelTabIcon,
  PanelTabStrip,
} from "../../../shared/panel/tab-strip";
import { IconButton } from "../../../shared/ui/icon-button";
import { AttachmentFileIcon } from "../../media/attachments/attachment-file-icon";
import { SidebarPanelHostDirective } from "../region/panel-host";
import { FilesPage, type RenderDetail } from "./files-page";
import { createFilesPanel, type FilesPanelInput, type FilesPanelTab } from "./files-panel";
import { publishHostedTabs } from "./hosted-tabs";
import { SessionWorkspaceRail } from "./session-workspace-rail";
import { useSessionPanelRailStyles } from "./side-file-styles";

type StripTab = PanelTab & {
  readonly source: FilesPanelTab["source"];
  /** The picture of an app. */
  readonly image: string | undefined;
};

let sequence = 0;

/**
 * The files of a session: the file browser, and a page for each open file or app:
 *
 *     <openclaw-chat-files-panel [files]="panel.files()" [workspace]="panel.workspace()"
 *       [browserPresented]="panel.catalogPresented()" [renderDetail]="detail" />
 *     <ng-template #detail let-detail>…</ng-template>
 *
 * `files` is one object, because the files store changes its previews in place: only a new object
 * tells that something in them is new. The element publishes its tabs (`hostedTabs` and the rest)
 * for the header of the region around it. Source: chat-files-panel.tsx.
 */
@Component({
  selector: "openclaw-chat-files-panel",
  imports: [
    AttachmentFileIcon,
    FilesPage,
    IconButton,
    IconDirective,
    PanelDivider,
    PanelHeader,
    PanelNewControl,
    PanelTabIcon,
    PanelTabStrip,
    SessionWorkspaceRail,
    TranslatePipe,
  ],
  templateUrl: "./chat-files-panel.html",
  styleUrl: "./styles/files-panel.css",
  encapsulation: ViewEncapsulation.None,
  hostDirectives: [SidebarPanelHostDirective],
  host: { "data-sidebar-panel-host": "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatFilesPanel {
  readonly files = input.required<FilesPanelInput>();
  readonly workspace = input<SessionWorkspaceProps>();
  /** The file browser is on screen. */
  readonly browserPresented = input(true);
  /** Draws an open file or app. */
  readonly renderDetail = input<RenderDetail>();

  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly catalog = viewChild.required<ElementRef<HTMLElement>>("catalog");
  protected readonly contentId = `chat-files-content-${++sequence}`;
  protected readonly icons = { folder: iconData.folder, app: iconData.puzzle };
  /** After the first drag the tree follows without movement. */
  protected readonly resized = signal(false);
  protected readonly panel = createFilesPanel(this.files, {
    content: () => this.content().nativeElement,
    catalog: () => this.catalog().nativeElement,
  });
  protected readonly tabStripTabs = computed((): StripTab[] =>
    this.panel.tabs().map(({ id, label, title, className, source }) => ({
      id,
      label,
      title,
      className,
      source,
      image:
        source.kind === "app"
          ? source.icons.find((icon) => isQuestionThumbnail(icon.src))?.src
          : undefined,
      domId: `${this.contentId}-tab-${id}`,
      closeLabel: `${t("browser.closeTab")}: ${label}`,
    })),
  );
  protected readonly measureWidth = () => this.content().nativeElement.clientWidth;

  constructor() {
    useSessionPanelRailStyles();
    const browse = this.createBrowseAction();
    publishHostedTabs(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement, this.panel, {
      actions: () => browse,
    });
  }

  protected closeTab(id: string): void {
    void this.panel.closeTab(id);
  }

  protected resizeTree(ratio: number): void {
    this.resized.set(true);
    this.panel.resizeTree(ratio);
  }

  /** The header of the region puts this button beside the tabs. */
  private createBrowseAction(): HTMLElement {
    const hostElement = inject(DOCUMENT).createElement("button");
    hostElement.type = "button";
    hostElement.className = "rail-header__action";
    hostElement.addEventListener("click", () => this.panel.showBrowser());
    const button = createComponent(IconButton, {
      environmentInjector: inject(EnvironmentInjector),
      hostElement,
    });
    button.setInput("size", 28);
    button.setInput("icon", iconData.folder);
    effect(() => button.setInput("label", t("chat.sidePanel.files")));
    button.setInput("label", t("chat.sidePanel.files"));
    inject(ApplicationRef).attachView(button.hostView);
    inject(DestroyRef).onDestroy(() => button.destroy());
    return hostElement;
  }
}
