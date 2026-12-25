import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type OnInit,
  TemplateRef,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import type { FilesPanel, FilesPanelDetail, FilesPanelPage } from "./files-panel";
import { createPreviewPage } from "./preview-page";

registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

export type RenderDetail = TemplateRef<{ $implicit: FilesPanelDetail }>;

/**
 * One open file or app of the files panel. Until the viewer draws its own bar, a bar with the name
 * stands in its place, so that nothing moves when it arrives.
 */
@Component({
  selector: "div[appFilesPage]",
  imports: [
    Button,
    IconButton,
    InlineAlert,
    NgTemplateOutlet,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TextOverflowDirective,
    TranslatePipe,
  ],
  template: `
    @let name = page().preview.label;
    @if (presentation() === "desktop") {
      <div
        class="chat-files-panel__fallback-rail chat-files-panel__path-bar session-panel-rail"
        data-presentation="desktop"
      >
        <span class="chat-files-panel__path" appTextOverflow [title]="name">{{ name }}</span>
      </div>
    }
    @if (presentation() === "mobile") {
      <div class="chat-files-panel__mobile-fallback-rail">
        <button
          appIconButton
          glyph="row"
          type="button"
          [size]="36"
          [icon]="icons.back"
          [label]="'chat.sidePanel.files' | t"
          (click)="panel().showBrowser()"
        ></button>
        <span class="chat-files-panel__mobile-name" appTextOverflow [title]="name">{{ name }}</span>
      </div>
    }
    <div class="chat-files-panel__reader">
      @let current = state();
      @switch (current.status) {
        @case ("loading") {
          <app-panel-loading-skeleton variant="files" [label]="'common.loading' | t" />
        }
        @case ("failed") {
          @if (presentation() === "desktop") {
            <app-panel-empty-state
              presentation="desktop"
              [icon]="icons.file"
              [heading]="'chat.detailPanel.unavailable' | t"
              [description]="current.message"
            >
              <button
                data-panel-action
                appButton
                kind="tertiary"
                type="button"
                (click)="panel().browseFiles(page().preview.id)"
              >
                {{ "chat.workspaceFiles.browseFiles" | t }}
              </button>
            </app-panel-empty-state>
          } @else {
            <app-inline-alert tone="danger" role="alert">{{ current.message }}</app-inline-alert>
          }
        }
        @case ("ready") {
          @if (renderDetail(); as detail) {
            <ng-container [ngTemplateOutlet]="detail" [ngTemplateOutletContext]="context()" />
          }
        }
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FilesPage implements OnInit {
  readonly page = input.required<FilesPanelPage>({ alias: "appFilesPage" });
  readonly panel = input.required<FilesPanel>();
  readonly presentation = input.required<"desktop" | "mobile" | undefined>();
  readonly renderDetail = input<RenderDetail>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  protected readonly icons = { back: iconData.chevronLeft, file: iconData.fileText };
  protected readonly state = createPreviewPage(this.page);
  private readonly browseFiles = () => this.panel().browseFiles(this.page().preview.id);
  protected readonly context = computed((): { $implicit: FilesPanelDetail } | null => {
    const state = this.state();
    return state.status === "ready"
      ? {
          $implicit: {
            content: state.content,
            previewId: this.page().preview.id,
            onBrowseFiles: this.browseFiles,
          },
        }
      : null;
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.panel().registerPage(this.page().preview.id, this.element));
  }
}
