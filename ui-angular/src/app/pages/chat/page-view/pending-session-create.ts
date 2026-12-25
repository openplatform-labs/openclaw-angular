import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { ChatPaneViewport } from "../../../chat/contracts/chat-pane";
import { FollowUpComposer } from "../../../chat/composer/shell";
import { ChatPaneHeader } from "../../../chat/header/menu/chat-pane-header";
import { ChatPaneMobileHeader } from "../../../chat/header/menu/chat-pane-mobile-header";
import type { ChatPaneHeaderProps } from "../../../chat/header/menu/pane-header.types";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ImageLightbox } from "../../../shared/lightbox/image-lightbox";
import { iconFor } from "../../../shared/ui/icons";
import type { MobileHeaderNoticeContent } from "../../../shell/sidebar/frame/mobile-header-notice";
import { CreationComposer } from "../../new-session/view/creation-composer";
import { createPendingSession, type PendingSession } from "../route-page";
import { PendingSessionBody } from "./pending-session-body";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const nothing = () => undefined;
let sessions = 0;

/** What a header needs of a session that has nothing else yet. */
const EMPTY_HEADER = {
  presented: false,
  session: undefined,
  catalog: false,
  editing: false,
  renameValue: "",
  workspaceRoot: null,
  workspaceLabel: null,
  workspaceIcon: null,
  parentSession: null,
  branch: null,
  branches: [],
  branchSwitchDisabledReason: null,
  platform: null,
  canReveal: false,
  copiedAction: null,
  onBeginRename: nothing,
  onRenameInput: nothing,
  onCommitRename: nothing,
  onCancelRename: nothing,
  onMenuOpenChange: nothing,
  onMenuAction: nothing,
  onOpenParentSession: nothing,
  onBranchSelect: nothing,
} satisfies Partial<ChatPaneHeaderProps>;

/**
 * Stands in the place of a pane while its session is created, and says why when that failed.
 * Port of ui/src/pages/chat/pending-session-create.tsx.
 */
@Component({
  selector: "openclaw-pending-session-create",
  imports: [
    ChatPaneHeader,
    ChatPaneMobileHeader,
    CreationComposer,
    FollowUpComposer,
    IconDirective,
    ImageLightbox,
    PendingSessionBody,
    TranslatePipe,
  ],
  template: `
    @let view = pending.view();
    <div class="sidebar-region">
      <div class="sidebar-region__header">
        @if (viewport()?.mergedChrome) {
          <app-chat-pane-mobile-header
            [title]="view.title"
            [titlePending]="view.titlePending"
            [incognito]="view.incognito"
            [navDrawerOpen]="viewport()?.navDrawerOpen ?? false"
            [notice]="notice()"
            [actions]="actions"
          />
        } @else {
          <app-chat-pane-header [props]="header()" />
        }
      </div>
      <section class="chat" data-region="main" [attr.aria-busy]="view.submitting">
        <div class="chat-main__conversation-frame">
          <div class="chat-main__conversation">
            <app-pending-session-body
              [view]="view"
              [messageKey]="paneId"
              [startedAt]="pending.startedAt"
              [openImage]="pending.openImage"
            />
            <div class="chat-footer">
              @if (view.composer; as composer) {
                <app-creation-composer
                  [composer]="composer"
                  [openImage]="pending.openImage"
                  [mobileComposer]="viewport()?.mergedChrome"
                />
              } @else {
                <app-follow-up-composer [props]="waitingComposer()" />
              }
            </div>
          </div>
        </div>
      </section>
    </div>
    <openclaw-image-lightbox [item]="pending.image()" (closeRequest)="pending.closeImage()" />
    <ng-template #actions>
      @if (view.close; as close) {
        <button
          type="button"
          class="mobile-header__control"
          [attr.aria-label]="'chat.splitView.closePane' | t"
          (click)="close()"
        >
          <svg [appIcon]="icons.close"></svg>
        </button>
      } @else {
        <button
          type="button"
          class="mobile-header__control"
          disabled
          [attr.aria-label]="'chat.sidebar.sessionMenu' | t: { session: view.title }"
        >
          <svg [appIcon]="icons.more"></svg>
        </button>
      }
    </ng-template>
  `,
  styleUrls: [
    "../conversation/styles/conversation.css",
    "../../../chat/side-panel/region/styles/region-grid.css",
    "./styles/pending-session.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingSessionCreate implements OnInit {
  /** Another session needs another element. */
  readonly sessionKey = input.required<string>();
  readonly viewport = input<ChatPaneViewport>();

  protected pending!: PendingSession;
  protected readonly paneId = `pending-create-${++sessions}`;
  protected readonly icons = { close: iconFor("x"), more: iconFor("moreHorizontal") };
  private readonly injector = inject(Injector);

  protected readonly notice = computed((): MobileHeaderNoticeContent | undefined => {
    const status = this.viewport()?.gatewayStatus;
    return status?.kind && status.kind !== "connected"
      ? { kind: "gateway", status: status.kind, onRetry: status.onRetry }
      : undefined;
  });

  protected readonly header = computed((): ChatPaneHeaderProps => {
    const { title, titlePending, incognito, close } = this.pending.view();
    const viewport = this.viewport();
    return {
      ...EMPTY_HEADER,
      paneId: this.paneId,
      narrow: viewport?.narrow ?? false,
      mergedChrome: false,
      gatewayStatus: viewport?.gatewayStatus,
      title,
      titlePending,
      incognito,
      ...(close ? { onClosePane: close } : {}),
    };
  });

  /** Nothing can be sent before the Gateway has the session. */
  protected readonly waitingComposer = computed((): ChatComposerProps => {
    const { incognito, agentId, assistantName, connected, submitting } = this.pending.view();
    return {
      paneId: this.paneId,
      sessionKey: this.sessionKey(),
      incognito,
      currentAgentId: agentId,
      assistantName,
      connected,
      canSend: false,
      sessionAdmitted: false,
      mobileComposer: this.viewport()?.mergedChrome ?? false,
      disabledReason: null,
      sending: submitting,
      messages: [],
      stream: null,
      queue: [],
      draft: "",
      modelCatalog: [],
      modelSwitching: false,
      sessions: null,
      onDraftChange: nothing,
      onSend: nothing,
      onQueueRemove: nothing,
    };
  });

  ngOnInit(): void {
    this.pending = runInInjectionContext(this.injector, () =>
      createPendingSession(this.sessionKey),
    );
  }
}
