import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  type OnInit,
} from "@angular/core";
import {
  notifyPanelHostedTabsChanged,
  type PanelHostedTabsElement,
} from "@ui/components/panel-hosted-tabs.ts";
import type { ChatDetailPanelProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import type { RegionHostedTab } from "../region/region-context";
import { createAttachmentDownload } from "./attachment-download";
import { DETAIL_PANEL, type DetailPanelContext } from "./detail-context";
import { createDetailPanel, type DetailPanelProps } from "./detail-panel";
import { createFileToolbar } from "./file-actions";
import { hostedAppTab } from "./hosted-app-tab";
import { SidebarPanel } from "./sidebar-panel";

type Props = ChatDetailPanelProps;

/** The panel asks its owner to close it. It bubbles. */
export const DETAIL_PANEL_CLOSE_EVENT = "chat-detail-panel-close";

/**
 * Files, images, attachments, canvas documents, diffs and rendered text beside the chat.
 *
 * The chat uses `ChatDetailSlot`, which connects it to the session. Alone it needs only its content:
 *
 *     <openclaw-chat-detail-panel
 *       [content]="content()"
 *       [attachmentRuntime]="runtime()"
 *       [onOpenImage]="openImage"
 *       (chat-detail-panel-close)="close()"
 *     />
 *
 * Keep the content object: another object is another selection. Text files need `FILE_EDITOR`.
 *
 * Port of ui/src/pages/chat/components/chat-detail-panel.tsx.
 */
@Component({
  selector: "openclaw-chat-detail-panel",
  imports: [SidebarPanel],
  template: "<app-sidebar-panel />",
  providers: [
    {
      provide: DETAIL_PANEL,
      useFactory: () => inject(ChatDetailPanel).context,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailPanel implements OnInit {
  readonly registerPanelHost = input<Props["registerPanelHost"]>();
  readonly attachmentChat = input<Props["attachmentChat"]>();
  readonly onScrollPortRef = input<Props["onScrollPortRef"]>();
  readonly panelPresentation = input<Props["panelPresentation"]>();
  readonly panelActive = input<Props["panelActive"]>(true);
  readonly filePresentation = input<Props["filePresentation"]>("desktop");
  readonly fileBack = input<Props["fileBack"]>(null);
  readonly filePresented = input<Props["filePresented"]>(true);
  readonly fileWorkspace = input<Props["fileWorkspace"]>(null);
  readonly onFileInteraction = input<Props["onFileInteraction"]>();
  readonly onFileDraftChange = input<Props["onFileDraftChange"]>();
  readonly content = input<Props["content"]>(null);
  readonly fileNavigation = input<Props["fileNavigation"]>(null);
  readonly execNode = input<Props["execNode"]>(null);
  readonly attachmentRuntime = input<Props["attachmentRuntime"]>({});
  readonly basePath = input<Props["basePath"]>("");
  readonly canvasPluginSurfaceUrl = input<Props["canvasPluginSurfaceUrl"]>(null);
  readonly embedSandboxMode = input<Props["embedSandboxMode"]>("scripts");
  readonly allowExternalEmbedUrls = input<Props["allowExternalEmbedUrls"]>(false);
  /** The owner draws the title and the close button. */
  readonly embedded = input<Props["embedded"]>(false);
  readonly onOpenWorkspaceFile = input<Props["onOpenWorkspaceFile"]>(null);
  readonly onBrowseFiles = input<Props["onBrowseFiles"]>();
  readonly onOpenSessionLink = input<Props["onOpenSessionLink"]>(null);
  readonly onRevealInWorkspace = input<Props["onRevealInWorkspace"]>(null);
  readonly onOpenImage = input<Props["onOpenImage"]>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly props = computed(
    (): DetailPanelProps => ({
      attachmentChat: this.attachmentChat(),
      onScrollPortRef: this.onScrollPortRef(),
      panelPresentation: this.panelPresentation(),
      panelActive: this.panelActive(),
      filePresentation: this.filePresentation(),
      fileBack: this.fileBack(),
      filePresented: this.filePresented(),
      fileWorkspace: this.fileWorkspace(),
      onFileInteraction: this.onFileInteraction(),
      onFileDraftChange: this.onFileDraftChange(),
      content: this.content(),
      fileNavigation: this.fileNavigation(),
      execNode: this.execNode(),
      attachmentRuntime: this.attachmentRuntime(),
      basePath: this.basePath(),
      canvasPluginSurfaceUrl: this.canvasPluginSurfaceUrl(),
      embedSandboxMode: this.embedSandboxMode(),
      allowExternalEmbedUrls: this.allowExternalEmbedUrls(),
      embedded: this.embedded(),
      onOpenWorkspaceFile: this.onOpenWorkspaceFile(),
      onBrowseFiles: this.onBrowseFiles(),
      onOpenSessionLink: this.onOpenSessionLink(),
      onRevealInWorkspace: this.onRevealInWorkspace(),
      onOpenImage: this.onOpenImage(),
    }),
  );

  /** For the parts of this panel. */
  readonly context: DetailPanelContext = this.createContext();

  constructor() {
    this.publishHostedTabs();
  }

  ngOnInit(): void {
    const release = this.registerPanelHost()?.(this.host);
    if (release) {
      this.destroyRef.onDestroy(release);
    }
  }

  private createContext(): DetailPanelContext {
    const editorHost = signal<HTMLElement | undefined>(undefined);
    const searchInput = signal<HTMLElement | undefined>(undefined);
    const searchToggle = signal<(() => HTMLElement | undefined) | undefined>(undefined);
    const panel = createDetailPanel(this.props, {
      editorHost,
      searchInput,
      searchToggle: () => searchToggle()?.(),
    });
    return {
      props: this.props,
      panel,
      toolbar: createFileToolbar(panel, { reveal: () => this.onRevealInWorkspace() ?? null }),
      attachmentDownload: createAttachmentDownload(() => {
        const content = this.content();
        return {
          content: content?.kind === "attachment" ? content : null,
          scope: panel.operationScope(),
        };
      }),
      mobile: computed(() => this.filePresentation() === "mobile"),
      elements: { editorHost, searchInput, searchToggle },
      close: () => this.close(),
    };
  }

  private close(): void {
    this.host.dispatchEvent(new CustomEvent(DETAIL_PANEL_CLOSE_EVENT, { bubbles: true }));
  }

  /** The side panel reads an open MCP app from the element, as it does for terminals. */
  private publishHostedTabs(): void {
    const { content } = this.context.panel;
    const tab = computed(() => hostedAppTab(content()));
    const tabs = computed((): RegionHostedTab[] => {
      const app = tab();
      if (!app) {
        return [];
      }
      const icons = app.identity?.icons ?? [];
      return [{ id: app.id, label: app.label, source: { kind: "app", icons } }];
    });
    Object.defineProperties(this.host, {
      hostedTabs: { configurable: true, get: () => untracked(tabs) },
      activeHostedTabId: { configurable: true, get: () => untracked(tab)?.id ?? null },
    });
    Object.assign(this.host, {
      selectHostedTab: () => {},
      closeHostedTab: () => {
        this.close();
        return Promise.resolve();
      },
    } satisfies Pick<PanelHostedTabsElement, "selectHostedTab" | "closeHostedTab">);
    effect(() => {
      const app = tab();
      untracked(() => notifyPanelHostedTabsChanged(this.host, [app?.label, app?.identity]));
    });
  }
}
