import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from "@angular/core";
import {
  bootComposerElement,
  settleBootComposer,
  snapshotBootComposerScroll,
} from "@ui/app/boot-composer.ts";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { flag } from "../carbon/carbon-element";

/**
 * The outline of a chat while its code or its messages load. Decoration, unless content is passed,
 * which then takes the place of the messages.
 *
 * The page shows the same outline before the app starts. Its styles in index.html, which know only
 * the names of ui, also place this one in a splash and in the area of a page, so that nothing moves
 * when the app takes over. The styles below stay out of their way with :where().
 */
@Component({
  selector: "app-loading-skeleton",
  template: `
    @if (!messagesOnly() && header()) {
      <div class="header loading-skeleton__header" aria-hidden="true">
        <div class="skeleton avatar loading-skeleton__avatar"></div>
        <div class="skeleton skeleton-line title loading-skeleton__title"></div>
      </div>
    }
    <div
      class="messages loading-skeleton__messages"
      [class.loading-skeleton__content]="hasContent()"
    >
      <ng-content>
        @if (!composer()) {
          <div
            class="message user loading-skeleton__message loading-skeleton__message--user"
            aria-hidden="true"
          >
            <div class="skeleton skeleton-line"></div>
            <div class="skeleton skeleton-line skeleton-line--medium"></div>
          </div>
          <div class="message loading-skeleton__message" aria-hidden="true">
            <div class="skeleton avatar loading-skeleton__avatar"></div>
            <div class="skeleton skeleton-line"></div>
            <div class="skeleton skeleton-line skeleton-line--long"></div>
            <div class="skeleton skeleton-line skeleton-line--medium"></div>
          </div>
        }
      </ng-content>
    </div>
    @if (!messagesOnly()) {
      <div
        #composerBox
        class="composer loading-skeleton__composer"
        [class.skeleton]="!draft()"
        [attr.aria-hidden]="draft() ? null : 'true'"
      ></div>
    }
  `,
  host: { class: "loading-skeleton" },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 32px;
      width: 100%;
      min-width: 0;
      height: 100%;
      min-height: min(50dvh, 360px);
      padding: 24px 32px 40px;
    }

    :where(.header) {
      display: flex;
      gap: 14px;
      align-items: center;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
    }

    :where(.avatar) {
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: var(--radius-full);
    }

    :where(.title) {
      width: 140px;
    }

    :where(.messages) {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 48px;
      width: min(100%, 760px);
      min-height: 0;
      margin: 24px auto 0;
      overflow: auto;
    }

    :where(.message) {
      display: grid;
      flex: none;
      gap: 14px;
      width: 85%;
    }

    :where(.user) {
      align-self: flex-end;
      width: 48%;
    }

    :where(.composer) {
      flex: none;
      width: min(100%, 760px);
      height: 112px;
      margin: auto auto 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
    }

    @media (max-width: 768px) {
      :host {
        gap: 24px;
        padding: 20px 20px 40px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingSkeleton {
  /** For a chat whose header and message box are there already. */
  readonly messagesOnly = input(false, { transform: flag });
  readonly header = input(true, { transform: flag });
  /**
   * Leaves out the messages and shows the message box of the page before the app started, if there
   * is one, so that a draft can go on while the rest loads.
   */
  readonly composer = input(false, { transform: flag });
  /** What is passed asks for an answer, for example an error with a button. */
  readonly hasContent = input(false, { transform: flag });

  protected readonly draft = signal<HTMLTextAreaElement | null>(null);
  private readonly composerBox = viewChild<ElementRef<HTMLElement>>("composerBox");

  constructor() {
    const injector = inject(Injector);
    afterNextRender(() => {
      const box = this.composerBox()?.nativeElement;
      const draft = this.composer() && box ? bootComposerElement() : null;
      if (!box || !draft) return;
      box.append(draft);
      this.draft.set(draft);
      settleBootComposer();
      // A shell that has just been drawn hides its page until it knows the route, and the browser
      // does not focus what is hidden.
      afterNextRender(settleBootComposer, { injector });
    });
    inject(DestroyRef).onDestroy(snapshotBootComposerScroll);
  }
}

/** The page, or a part of it, is on its way. Announced once as "Loading". */
@Component({
  selector: "app-loading-state",
  imports: [LoadingSkeleton],
  template: `
    <app-loading-skeleton
      [messagesOnly]="messagesOnly()"
      [header]="header()"
      [composer]="composer()"
    />
  `,
  host: {
    role: "status",
    "aria-live": "polite",
    "[attr.aria-label]": "label()",
    "[attr.aria-busy]": 'messagesOnly() ? "true" : null',
  },
  styles: `
    :host {
      display: flex;
      flex: 1 1 auto;
      width: 100%;
      min-width: 0;
      min-height: min(50dvh, 360px);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadingState {
  private readonly i18n = inject(I18nService);

  readonly messagesOnly = input(false, { transform: flag });
  readonly header = input(true, { transform: flag });
  readonly composer = input(false, { transform: flag });
  protected readonly label = computed(() => this.i18n.t("common.loading"));
}

/** Which outline of ui/index.html fits the address. */
function splashRoute({ pathname, search }: Location = window.location): string {
  const basePath = document.documentElement.dataset["openclawControlUiBasePath"] ?? "";
  const path = pathname.slice(basePath.length) || "/";
  if (/^\/new\/?$/u.test(path)) return "new";
  if (/^\/(?:settings\/)?sessions\/?$/u.test(path)) return "sessions";
  if (/^\/(?:automations|cron)\/?$/u.test(path)) return "cron";
  if (/^\/settings(?:\/|$)/u.test(path)) return "settings";
  const chat = /^\/chat(?:\/|$)/u.test(path) && !new URLSearchParams(search).has("catalog");
  return chat ? "chat" : "other";
}

/**
 * The whole window before the app is connected, exactly as index.html shows it before the app
 * starts, and with its styles. Pass content, such as an error, to replace the outline of the
 * messages, and another picture of the sidebar with `[splashSidebar]`.
 */
@Component({
  selector: "app-connecting-splash",
  imports: [LoadingSkeleton],
  template: `
    <div class="connect-splash__layout">
      <div class="sidebar" aria-hidden="true">
        <ng-content select="[splashSidebar]">
          <aside #picture class="connect-splash__sidebar status-sidebar"></aside>
        </ng-content>
      </div>
      <div class="main connect-splash__main">
        @if (hasContent()) {
          <app-loading-skeleton hasContent [composer]="composer()">
            <div (mousedown)="$event.stopPropagation()"><ng-content /></div>
          </app-loading-skeleton>
        } @else {
          <app-loading-skeleton [composer]="composer()" />
          @if (status()) {
            <span
              class="status connect-splash__status"
              aria-hidden="true"
              (mousedown)="$event.stopPropagation()"
              >{{ status() }}</span
            >
          }
        }
      </div>
    </div>
  `,
  host: {
    class: "connect-splash connect-splash--skeleton",
    role: "status",
    "aria-live": "polite",
    "[attr.aria-label]": "label()",
    "[attr.data-route]": "route",
    "[attr.data-chat]": 'route === "chat" ? "" : null',
    "(mousedown)": "drag($event)",
  },
  styles: `
    .sidebar {
      display: grid;
      min-width: 0;
      overflow: hidden;
    }

    /* As .connect-splash__sidebar in index.html. */
    @media (max-width: 900px),
      (max-width: 932px) and (max-height: 500px) and (orientation: landscape) {
      .sidebar {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectingSplash {
  private readonly i18n = inject(I18nService);

  readonly status = input<string>();
  readonly composer = input(false, { transform: flag });
  readonly hasContent = input(false, { transform: flag });
  protected readonly label = computed(() => this.status() ?? this.i18n.t("common.loading"));
  protected readonly drag = beginNativeWindowDrag;
  protected readonly route = splashRoute();
  private readonly picture = viewChild<ElementRef<HTMLElement>>("picture");

  constructor() {
    // Drawn in index.html, for the page that says why the app does not start.
    const picture = document.getElementById("openclaw-status-sidebar");
    afterRenderEffect({
      write: () => {
        const copies = Array.from(picture?.children ?? [], (node) => node.cloneNode(true));
        this.picture()?.nativeElement.replaceChildren(...copies);
      },
    });
  }
}
