import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  SecurityContext,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { DomSanitizer } from "@angular/platform-browser";
import type { SessionDiscussionInfo, SessionDiscussionState } from "@openclaw/gateway-protocol";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { postWidgetTheme, registerWidgetThemeFrame } from "@ui/lib/widget-theme.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { afterRender } from "../viewers/after-render";
import { resolveDiscussionEmbedUrl, resolveDiscussionUrl } from "./discussion-url";

registerEnglishCatalog(registerChatSessionEnglish);

export type SessionDiscussionLoader = (sessionKey: string) => Promise<SessionDiscussionInfo>;
export type SessionDiscussionListener = (
  sessionKey: string,
  state: SessionDiscussionState,
  openUrl: string | null,
) => void;

type Request = readonly [
  sessionKey: string,
  loadInfo: SessionDiscussionLoader | null,
  openDiscussion: SessionDiscussionLoader | null,
  sourceGeneration: number,
  canOpen: boolean,
];
type Progress = {
  readonly request: Request;
  readonly phase: "opening" | "shown" | "failed";
  readonly info?: SessionDiscussionInfo | null;
  readonly error?: unknown;
};

/**
 * The discussion of the session in another app, such as a channel, in a frame. Where there is none
 * yet and the reader may write, it opens one.
 *
 * Port of ui/src/pages/chat/components/session-discussion-panel.tsx.
 */
@Component({
  selector: "openclaw-session-discussion",
  imports: [Button, InlineAlert, PanelEmptyState, PanelLoadingSkeleton, TranslatePipe],
  template: `
    @let state = progress();
    @if (state?.phase === "failed") {
      <div class="session-discussion__empty">
        <app-inline-alert tone="danger">{{ failure() }}</app-inline-alert>
      </div>
    } @else if (state?.phase !== "shown") {
      @if (request()[0] && request()[1]) {
        <app-panel-loading-skeleton
          variant="discussion"
          [label]="
            (state?.phase === 'opening'
              ? 'chat.sessionDiscussion.opening'
              : 'chat.sessionDiscussion.loading'
            ) | t
          "
        />
      }
    } @else if (frameUrl(); as url) {
      <div class="session-discussion__open">
        <iframe
          #frame
          class="session-discussion__frame"
          sandbox="allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts"
          [src]="url"
          [title]="'chat.sessionDiscussion.frameTitle' | t"
          (load)="sendTheme()"
        ></iframe>
      </div>
    } @else if (notice(); as notice) {
      <app-panel-empty-state
        [presentation]="presentation()"
        [icon]="icon"
        [heading]="'chat.sidePanel.discussion' | t"
        [description]="notice.text"
      >
        @if (notice.openUrl; as url) {
          <a
            appButton
            kind="tertiary"
            data-panel-action
            target="_blank"
            rel="noopener"
            [href]="url"
            >{{ "chat.sessionDiscussion.openExternal" | t }}</a
          >
        }
      </app-panel-empty-state>
    }
  `,
  styles: `
    :host,
    .session-discussion__open {
      display: flex;
      flex: 1 1 0;
      min-width: 0;
      min-height: 0;
    }

    :host {
      height: 100%;
    }

    .session-discussion__open {
      flex-direction: column;
    }

    .session-discussion__empty {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-width: 0;
      padding: 24px;
      color: var(--muted);
    }

    app-inline-alert {
      max-width: 100%;
    }

    .session-discussion__frame {
      flex: 1;
      width: 100%;
      min-height: 0;
      border: 0;
      background: var(--panel);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiscussionPanel {
  readonly sessionKey = input("");
  readonly loadInfo = input<SessionDiscussionLoader | null>(null);
  readonly openDiscussion = input<SessionDiscussionLoader | null>(null);
  readonly onStateChange = input<SessionDiscussionListener | null>(null);
  /** The connection may open a discussion where there is none. */
  readonly canOpen = input(true);
  /** Another number means that the functions reach another connection. */
  readonly sourceGeneration = input(0);
  readonly presentation = input<"desktop" | "mobile">();

  private readonly injector = inject(Injector);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>("frame");
  private readonly latest = signal<Progress | null>(null);

  protected readonly icon = iconData.messageSquare;
  protected readonly request = computed(
    (): Request => [
      this.sessionKey().trim(),
      this.loadInfo(),
      this.openDiscussion(),
      this.sourceGeneration(),
      this.canOpen(),
    ],
    { equal: sameScope },
  );
  /** What belongs to an older request is not shown. */
  protected readonly progress = computed(() => {
    const latest = this.latest();
    return latest?.request === this.request() ? latest : null;
  });
  protected readonly failure = computed(() => formatUiError(this.progress()?.error));
  private readonly embedUrl = computed(() => {
    const info = this.progress()?.info;
    return info?.state === "open" ? resolveDiscussionEmbedUrl(info.embedUrl) : null;
  });
  protected readonly frameUrl = computed(() => {
    const url = this.embedUrl();
    return url === null
      ? null
      : this.sanitizer.bypassSecurityTrustResourceUrl(
          this.sanitizer.sanitize(SecurityContext.URL, url) ?? "",
        );
  });
  protected readonly notice = computed(() => {
    const info = this.progress()?.info;
    if (!info || info.state === "none") {
      return null;
    }
    return info.state === "available" && !this.canOpen()
      ? { text: t("chat.sessionDiscussion.requiresWriteAccess"), openUrl: null }
      : {
          text: t("chat.sessionDiscussion.unavailable"),
          openUrl: info.state === "open" ? resolveDiscussionUrl(info.openUrl) : null,
        };
  });

  constructor() {
    let destroyed = false;
    inject(DestroyRef).onDestroy(() => (destroyed = true));
    effect((onCleanup) => {
      const request = this.request();
      let active = true;
      onCleanup(() => (active = false));
      const isCurrent = () => active && !destroyed && untracked(this.request) === request;
      untracked(() => void this.read(request, isCurrent));
    });
    afterRenderEffect((onCleanup) => {
      const frame = this.frame()?.nativeElement;
      const url = this.embedUrl();
      if (frame && url) {
        onCleanup(registerWidgetThemeFrame(frame, new URL(url).origin));
      }
    });
  }

  protected sendTheme(): void {
    const frame = this.frame()?.nativeElement;
    const url = this.embedUrl();
    if (frame && url) {
      postWidgetTheme(frame, new URL(url).origin);
    }
  }

  private async read(request: Request, isCurrent: () => boolean): Promise<void> {
    const [sessionKey, loadInfo, openDiscussion, , canOpen] = request;
    if (!loadInfo || !sessionKey) {
      return;
    }
    const report = ({ state, openUrl }: SessionDiscussionInfo) =>
      this.onStateChange()?.(sessionKey, state, resolveDiscussionUrl(openUrl));
    try {
      let info = await loadInfo(sessionKey);
      if (!isCurrent()) {
        return;
      }
      if (info.state === "available" && canOpen && openDiscussion) {
        this.latest.set({ request, phase: "opening" });
        report(info);
        // The owner can answer with other inputs, for example without the right to open one.
        await afterRender(this.injector);
        if (!isCurrent()) {
          return;
        }
        info = (await openDiscussion(sessionKey)) ?? info;
        if (!isCurrent()) {
          return;
        }
      }
      report(info);
      if (isCurrent()) {
        this.latest.set({ request, phase: "shown", info });
      }
    } catch (error) {
      if (isCurrent()) {
        this.latest.set({ request, phase: "failed", error });
      }
    }
  }
}
