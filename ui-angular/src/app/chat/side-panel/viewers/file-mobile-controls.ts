import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatMediaEnglish } from "@ui/i18n/locales/en-chat-media.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MobileFileBack } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { DETAIL_PANEL } from "./detail-context";
import { DetailElementDirective } from "./detail-element.directive";
import { FileActionMenu } from "./file-action-menu";
import { mobilePreviewToggle, type FileAction } from "./file-actions";
import { createSearchDismissal } from "./search-dismissal";

registerEnglishCatalog(registerChatMediaEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);

/**
 * The bar of an open file on a phone: back, name, the buttons inside the element, and a menu:
 *
 *     <div appSidebarFileMobileRail [name]="name" [identity]="path" [actions]="menu()">
 *       <app-file-download-button buttonClass="sidebar-file-mobile__button" … />
 *     </div>
 */
@Component({
  selector: "div[appSidebarFileMobileRail]",
  imports: [FileActionMenu, IconDirective, Tooltip, TranslatePipe],
  template: `
    @if (back(); as back) {
      <button
        type="button"
        class="sidebar-file-mobile__button"
        [attr.aria-label]="back.label"
        [appTooltip]="back.label"
        (click)="back.onBack()"
      >
        <svg [appIcon]="icons.back"></svg>
      </button>
    }
    <span class="sidebar-file-mobile__identity" role="group" [attr.aria-label]="identity()">
      <span class="sidebar-file-mobile__name">{{ name() }}</span>
    </span>
    <div class="sidebar-file-mobile__rail-actions">
      <ng-content />
      <app-file-action-menu
        placement="bottom-end"
        triggerClass="sidebar-file-mobile__button"
        [label]="'chat.workspaceFiles.actions' | t"
        [actions]="actions()"
      />
    </div>
  `,
  host: { class: "sidebar-file-mobile__rail" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFileMobileRail {
  readonly name = input.required<string>();
  readonly identity = input.required<string>();
  readonly back = input<MobileFileBack | null>();
  readonly actions = input<readonly FileAction[]>([]);

  protected readonly icons = { back: iconData.chevronLeft };
}

/** The floating buttons over a text file on a phone: preview, edit, search, and save. */
@Component({
  selector: "div[appSidebarFileMobileTextControls]",
  imports: [DetailElementDirective, IconDirective, Tooltip, TranslatePipe],
  templateUrl: "./file-mobile-text-controls.html",
  host: { class: "sidebar-file-mobile__floating" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFileMobileTextControls {
  readonly canEdit = input.required<boolean>();

  private readonly context = inject(DETAIL_PANEL);
  private readonly container = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly searchBar = viewChild<ElementRef<HTMLElement>>("searchBar");
  private readonly searchButton = viewChild<ElementRef<HTMLElement>>("searchButton");
  protected readonly edit = this.context.panel.edit;
  protected readonly search = this.context.panel.presentation.search;
  protected readonly icons = {
    preview: iconData.bookOpenText,
    source: iconData.fileCode,
    edit: iconData.edit,
    search: iconData.search,
    previous: iconData.chevronUp,
    next: iconData.chevronDown,
    close: iconData.x,
  };
  protected readonly mode = computed(() => mobilePreviewToggle(this.context.panel));
  protected readonly counter = computed(() => {
    const { matches, currentIndex } = this.search;
    return `${matches().length ? currentIndex() + 1 : 0}/${matches().length}`;
  });
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;

  constructor() {
    const { searchToggle } = this.context.elements;
    const toggle = () => this.searchButton()?.nativeElement;
    searchToggle.set(toggle);
    inject(DestroyRef).onDestroy(() =>
      searchToggle.update((current) => (current === toggle ? undefined : current)),
    );
    createSearchDismissal(this.context.panel, {
      controls: () => this.container,
      searchBar: () => this.searchBar()?.nativeElement,
      active: () => this.context.props().filePresented !== false,
    });
  }

  protected closeByKey(event: KeyboardEvent): void {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      this.search.close("escape");
    }
  }

  protected searchKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") {
      this.search.keydown(event);
    }
  }
}

/** The floating button over a picture on a phone. */
@Component({
  selector: "div[appSidebarFileMobileImageControls]",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="sidebar-file-mobile__capsule sidebar-file-mobile__image">
      <button
        type="button"
        class="sidebar-file-mobile__button"
        [attr.aria-label]="'chat.imageLightbox.open' | t: { title: name() }"
        (click)="onExpand()()"
      >
        <svg [appIcon]="expandIcon"></svg>
      </button>
    </div>
  `,
  host: { class: "sidebar-file-mobile__floating" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarFileMobileImageControls {
  readonly name = input.required<string>();
  readonly onExpand = input.required<() => void>();

  protected readonly expandIcon = iconData.maximize;
}
