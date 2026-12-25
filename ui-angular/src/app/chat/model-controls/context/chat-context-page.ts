import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { iconFor } from "../../../shared/ui/icons";
import type { ScrollPortRef } from "./chat-context-panel";
import { ContextCompactButton } from "./context-compact-button";
import {
  createContextInspector,
  type ContextInspectorDetails,
  type ContextInspectorRow,
} from "./context-inspector";

/** Port of ChatContextPage and ContextInspector in ui/src/pages/chat/components/chat-context-panel.tsx. */
@Component({
  selector: "app-chat-context-page",
  imports: [ContextCompactButton, IconDirective, PanelEmptyState],
  templateUrl: "./chat-context-page.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatContextPage {
  readonly details = input<ContextInspectorDetails>();
  readonly presented = input(false);
  readonly onScrollPortRef = input<ScrollPortRef>();

  protected readonly inspector = createContextInspector({
    details: this.details,
    presented: this.presented,
  });
  protected readonly icons = {
    context: iconFor("layers"),
    refresh: iconFor("refresh"),
    search: iconFor("search"),
    chevron: iconFor("chevronRight"),
  };
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly port = viewChild<ElementRef<HTMLElement>>("port");
  private readonly search = viewChild<ElementRef<HTMLInputElement>>("search");

  constructor() {
    effect((onCleanup) => {
      const port = this.port()?.nativeElement;
      const release = port && this.onScrollPortRef()?.(port);
      if (release) {
        onCleanup(release);
      }
    });
  }

  /** The bar speaks for rows that take room now, not for those that are loaded on demand. */
  protected point(row: ContextInspectorRow): void {
    this.inspector.point(row.deferred ? null : row.id);
  }

  /** Escape closes the open row before the page. */
  protected keydown(event: KeyboardEvent): void {
    const closed = event.key === "Escape" ? this.inspector.closeRow() : null;
    if (closed) {
      event.preventDefault();
      event.stopPropagation();
      this.host.querySelector<HTMLElement>(`[data-context-category="${closed}"]`)?.focus();
    }
  }

  protected focusOut(event: FocusEvent, page: HTMLElement): void {
    if (!(event.relatedTarget instanceof Node) || !page.contains(event.relatedTarget)) {
      this.inspector.point(null);
    }
  }

  /** The button goes away, so the focus moves on to the search that takes its place. */
  protected showAll(): void {
    this.inspector.showAll();
    afterNextRender(() => this.search()?.nativeElement.focus(), { injector: this.injector });
  }
}
