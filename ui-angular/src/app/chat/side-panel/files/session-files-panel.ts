import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  type Signal,
} from "@angular/core";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { PanePanelData } from "../../../pages/chat/panels/panel-views";
import {
  createWorkspacePanel,
  type WorkspacePanel,
} from "../../../pages/chat/panels/workspace-panel";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { ChatFilesPanel } from "./chat-files-panel";
import { FILE_VIEWER } from "./file-viewer";
import type { FilesPanelDetail } from "./files-panel";

/** One page of the files panel, as long as it is open. */
@Component({
  selector: "app-session-file-detail",
  imports: [ChatImportBoundary, PanelLoadingSkeleton, TranslatePipe],
  template: `
    <app-chat-import-boundary
      [source]="viewer.component"
      [inputs]="inputs()"
      [fallback]="loading"
    />
    <ng-template #loading>
      <app-panel-loading-skeleton variant="files" [label]="'common.loading' | t" />
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionFileDetail implements OnInit {
  readonly panel = input.required<WorkspacePanel>();
  readonly detail = input.required<FilesPanelDetail>();

  protected readonly viewer = inject(FILE_VIEWER);
  private readonly injector = inject(Injector);
  private props!: Signal<ChatDetailSlotProps>;
  protected readonly inputs = computed(() => this.viewer.inputs(this.props()));

  ngOnInit(): void {
    this.props = runInInjectionContext(this.injector, () => this.panel().detail(this.detail));
  }
}

/** The files of the session in the side region of a chat pane. */
@Component({
  selector: "app-session-files-panel",
  imports: [ChatFilesPanel, SessionFileDetail],
  template: `
    <openclaw-chat-files-panel
      [files]="panel.files()"
      [workspace]="panel.workspace()"
      [browserPresented]="panel.catalogPresented()"
      [renderDetail]="viewer"
    />
    <ng-template #viewer let-detail>
      <app-session-file-detail [panel]="panel" [detail]="detail" />
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionFilesPanel implements OnInit {
  readonly data = input.required<PanePanelData>();

  private readonly injector = inject(Injector);
  protected panel!: WorkspacePanel;

  ngOnInit(): void {
    this.panel = runInInjectionContext(this.injector, () => createWorkspacePanel(this.data()));
  }
}
