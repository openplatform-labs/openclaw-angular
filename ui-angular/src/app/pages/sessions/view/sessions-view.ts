import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  Injector,
  ViewEncapsulation,
} from "@angular/core";
import { hasMenuSurface } from "@ui/components/menu-surface.ts";
import { hasModalSurface } from "@ui/components/overlay-registry.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { AgentScopeControl } from "../../../shared/identity/agent-scope-control";
import { sessionsPageMenuProps } from "../../../shared/session-actions/adapters/sessions-page-menu";
import { SessionDialogs } from "../../../shared/session-actions/views/session-dialogs";
import { SessionMenuPanel } from "../../../shared/session-actions/views/session-menu-panel";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";
import { SettingsPage, SettingsWorkspace } from "../../../shared/settings-kit/settings-page";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { injectSessionHub, SessionHub, SessionSkeletonRows } from "../hub";
import { SessionList } from "../list/session-list";
import { SessionLoadMore } from "../list/session-load-more";
import { SessionsPageStore } from "../state";
import { SessionSelectionBar } from "../toolbar/selection-bar";
import { SessionsToolbar } from "../toolbar/sessions-toolbar";
import { TranscriptSearchResults } from "../transcript-search/transcript-search-results";

/** All sessions, as a list that can be searched, narrowed, grouped and cleaned up. */
@Component({
  selector: "openclaw-sessions-page",
  imports: [
    AgentScopeControl,
    CdsButton,
    HubPageHeader,
    IconDirective,
    InlineAlert,
    SessionHub,
    SessionList,
    SessionLoadMore,
    SessionMenuPanel,
    SessionSelectionBar,
    SessionSkeletonRows,
    SessionsToolbar,
    SettingsPage,
    SettingsWorkspace,
    TranscriptSearchResults,
    TranslatePipe,
  ],
  templateUrl: "./sessions-view.html",
  styles: `
    openclaw-sessions-page {
      display: block;
      min-width: 0;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "(document:keydown.escape)": "leaveSelection($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionsView {
  protected readonly store = inject(SessionsPageStore);
  protected readonly hub = injectSessionHub("sessions");
  protected readonly menuProps = sessionsPageMenuProps(this.store);
  protected readonly icons = {
    filtered: iconFor("search"),
    empty: iconFor("messageSquare"),
  };
  private readonly document = inject(DOCUMENT);

  constructor() {
    inject(SessionDialogs);
    this.keepFocusOnToolbar();
  }

  /** The toolbar and the bar of the selection take turns, with the button that has the focus. */
  private keepFocusOnToolbar(): void {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const injector = inject(Injector);
    let shown = this.store.selecting();
    effect(() => {
      const selecting = this.store.selecting();
      if (selecting === shown) return;
      shown = selecting;
      const next = selecting ? ".sessions-selection__exit" : ".sessions-select";
      afterNextRender(
        () => {
          const { activeElement, body } = this.document;
          if (!activeElement || activeElement === body) {
            host.querySelector<HTMLElement>(next)?.focus({ preventScroll: true });
          }
        },
        { injector },
      );
    });
  }

  protected leaveSelection(event: Event): void {
    if (
      this.store.selecting() &&
      !event.defaultPrevented &&
      !hasModalSurface(this.document) &&
      !hasMenuSurface(this.document)
    ) {
      event.preventDefault();
      this.store.stopSelecting();
    }
  }
}
