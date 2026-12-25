import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createMobileSheetScrollFadeConnection } from "@ui/pages/chat/chat-mobile-scroll-fades.runtime.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  canExpandSheet,
  canResizeSheet,
  createMobileSheetDrag,
} from "../../../pages/chat/panels/mobile-sheet-drag";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";
import { afterRender } from "../viewers/after-render";
import { ScrollPortDirective } from "./mobile-panel-launcher";
import { PaneViewOutlet } from "./pane-view-outlet";
import { REGION_CONTEXT } from "./region-context";

/** Darkens the conversation behind a high sheet. A tap on it closes the sheet. */
@Component({
  selector: "app-mobile-host-backdrop",
  template: `
    @if (context.mobileHost(); as host) {
      <div
        class="chat-mobile-host__backdrop"
        aria-hidden="true"
        [hidden]="hidden()"
        (pointerdown)="press($event)"
        (pointerup)="release($event)"
        (pointercancel)="forget()"
        (pointerleave)="forget()"
        (click)="click($event)"
      ></div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileHostBackdrop {
  protected readonly context = inject(REGION_CONTEXT);
  protected readonly hidden = computed(() => {
    const host = this.context.mobileHost();
    return (
      !host?.open ||
      host.suspended ||
      (host.mode !== "expanded" && host.destination.page?.presentation !== "sheet")
    );
  });
  private pointer: number | undefined;
  private tapped = false;

  protected press(event: PointerEvent): void {
    this.pointer = event.pointerId;
    this.tapped = false;
  }

  /** The click of a tap that began on the sheet must not close it. */
  protected release(event: PointerEvent): void {
    this.tapped = this.pointer === event.pointerId;
    this.pointer = undefined;
  }

  protected forget(): void {
    this.pointer = undefined;
    this.tapped = false;
  }

  protected click(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.tapped) {
      this.context.mobileHost()?.close();
    }
    this.tapped = false;
  }
}

/** Grabber and header of the sheet. Source: MobileHostChrome. */
@Component({
  selector: "app-mobile-host-chrome",
  imports: [IconDirective, PaneViewOutlet, TextOverflowDirective, TranslatePipe],
  template: `
    @if (context.mobileHost(); as host) {
      @let destination = host.destination;
      @let expanded = host.mode === "expanded";
      @if (resizable()) {
        <button
          type="button"
          class="chat-mobile-host__grabber"
          [attr.aria-label]="grabberLabel()"
          (pointerdown)="drag.start($event)"
          (pointermove)="drag.move($event)"
          (pointerup)="drag.end($event)"
          (lostpointercapture)="drag.end($event)"
          (pointercancel)="drag.cancel()"
          (click)="drag.toggle($event)"
        >
          <span></span>
        </button>
      }
      <header
        class="chat-mobile-host__header"
        (pointerdown)="drag.startFromHeader($event)"
        (pointermove)="drag.move($event)"
        (pointerup)="drag.end($event)"
        (lostpointercapture)="drag.end($event)"
        (pointercancel)="drag.cancel()"
      >
        <button
          type="button"
          class="chat-mobile-host__circle"
          [attr.aria-label]="(returns() ? 'common.back' : 'common.close') | t"
          (click)="returns() ? host.back() : host.close()"
        >
          <svg [appIcon]="returns() ? icons.chevronLeft : icons.x"></svg>
        </button>
        @if (destination.page; as page) {
          @if (page.details?.kind === "pull-request") {
            <div
              class="chat-mobile-host__title"
              data-details-route="pull-request"
              [title]="page.title"
            >
              <ng-container [appPaneView]="page.headingView ?? titleText" />
            </div>
          } @else {
            <div
              appTextOverflow
              class="chat-mobile-host__title"
              [attr.data-details-route]="page.details?.kind"
            >
              <ng-container [appPaneView]="page.headingView ?? titleText" />
            </div>
          }
          <ng-template #titleText>{{ page.title }}</ng-template>
        } @else {
          <div class="chat-mobile-host__segments">
            <button
              type="button"
              [attr.aria-pressed]="destination.area === 'details'"
              (click)="host.navigate({ area: 'details' })"
            >
              {{ "chat.sessionDetails.title" | t }}
            </button>
            <button
              type="button"
              [attr.aria-pressed]="destination.area === 'panels'"
              (click)="host.navigate({ area: 'panels' })"
            >
              {{ "chat.sessionHeader.panels" | t }}
            </button>
          </div>
        }
        <ng-container [appPaneView]="destination.page?.actionsView" />
        @if (expandable()) {
          <button
            type="button"
            class="chat-mobile-host__circle"
            [attr.aria-label]="expandLabel()"
            (click)="drag.toggleExpanded()"
          >
            <svg
              [appIcon]="expanded ? icons.sessionPanelRestore : icons.sessionPanelExpand"
            ></svg>
          </button>
        }
        @if (returns()) {
          <button
            type="button"
            class="chat-mobile-host__circle"
            [attr.aria-label]="'common.close' | t"
            (click)="host.close()"
          >
            <svg [appIcon]="icons.x"></svg>
          </button>
        }
      </header>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileHostChrome {
  protected readonly context = inject(REGION_CONTEXT);
  private readonly i18n = inject(I18nService);
  protected readonly icons = iconData;

  protected readonly expandable = computed(() => canExpandSheet(this.context.mobileHost()));
  protected readonly resizable = computed(() => canResizeSheet(this.context.mobileHost()));
  /** A page leads back to where it was opened. */
  protected readonly returns = computed(() => {
    const destination = this.context.mobileHost()?.destination;
    return Boolean(destination?.page && destination.backTo);
  });
  protected readonly expandLabel = computed(() =>
    this.context.mobileHost()?.mode === "expanded"
      ? this.i18n.t("common.restore")
      : this.i18n.t("chat.sidePanel.expandPanel", {
          panel: this.i18n.t("chat.sidePanel.label"),
        }),
  );
  protected readonly grabberLabel = computed(() =>
    this.expandable()
      ? this.expandLabel()
      : this.i18n.t("board.widget.resizeHandle", {
          title: this.context.mobileHost()?.destination.page?.title ?? "",
        }),
  );
  protected readonly drag = this.createDrag();

  constructor() {
    const { sheet } = this.context.elements;
    this.markScrolling(sheet);
    const active = computed(() => Boolean(this.context.mobileHost()));
    afterRenderEffect((onCleanup) => {
      const fades = this.context.mobileScrollFades();
      if (!active() || !fades) {
        return;
      }
      const presentation = untracked(this.context.visualPresentation);
      onCleanup(
        fades.connect((ports) =>
          createMobileSheetScrollFadeConnection(ports, sheet, presentation),
        ),
      );
    });
  }

  private createDrag() {
    const { elements } = this.context;
    const injector = inject(Injector);
    return createMobileSheetDrag(
      this.context.mobileHost,
      {
        region: () => elements.shell,
        sheet: () => elements.sheet,
        chromeHeight: () => this.context.readMobileChromeHeight(),
      },
      () => afterRender(injector),
    );
  }

  /** The scroll bars of a phone are only drawn while something moves. */
  private markScrolling(sheet: HTMLElement): void {
    const marked = new Set<HTMLElement>();
    const unmark = (element: HTMLElement) => {
      element.removeAttribute("data-mobile-scrolling");
      marked.delete(element);
    };
    const options = { capture: true, passive: true };
    const stops = [
      listen(
        sheet,
        "scroll",
        ({ target }) => {
          if (
            untracked(this.context.mobileHost) &&
            target instanceof HTMLElement &&
            !marked.has(target)
          ) {
            target.setAttribute("data-mobile-scrolling", "");
            marked.add(target);
          }
        },
        options,
      ),
      listen(
        sheet,
        "scrollend",
        ({ target }) => {
          if (target instanceof HTMLElement) {
            unmark(target);
          }
        },
        options,
      ),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      [...marked].forEach(unmark);
    });
  }
}

/** A page that a panel opened over the sheet, such as a file. Source: MobileHostPage. */
@Component({
  selector: "app-mobile-host-page",
  imports: [PaneViewOutlet, ScrollPortDirective],
  template: `
    @if (page(); as page) {
      <div #port appScrollPort class="chat-mobile-host__page" [attr.data-mobile-page]="page.key">
        <ng-container [appPaneView]="page.view" />
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  providers: [
    {
      provide: TranscriptRowContext,
      useFactory: (): TranscriptRowContext => inject(MobileHostPage).content,
    },
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileHostPage {
  private readonly context = inject(REGION_CONTEXT);
  private readonly port = viewChild<ElementRef<HTMLElement>>("port");
  protected readonly page = computed(() => {
    const page = this.context.mobileHost()?.destination.page;
    return page && !page.details ? page : undefined;
  });
  private readonly key = computed(() => this.page()?.key ?? "");
  /** Stops polling and playing in a page that is only kept. */
  readonly content: TranscriptRowContext = {
    key: this.key,
    presented: computed(() => {
      const host = this.context.mobileHost();
      return Boolean((host?.open || host?.exiting) && !host.suspended);
    }),
    messageElementRef: () => () => undefined,
    onDisconnect: () => () => undefined,
  };

  constructor() {
    const opened = signal<string | null>(null);
    afterRenderEffect(() => {
      const key = this.key();
      const port = this.port()?.nativeElement;
      if (port && key !== untracked(opened)) {
        port.scrollTop = 0;
      }
      opened.set(port ? key : null);
    });
  }
}
