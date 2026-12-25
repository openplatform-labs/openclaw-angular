import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type Type,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LazyPart } from "../../shell/outlet/lazy-part";
import { DocumentMessage } from "../../shell/root/document-message.component";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { RootPart } from "../../shell/root/root-part.component";

/** The views that this version has, by the kind of what the window shows. */
const VIEWS: Partial<Record<string, () => Promise<Type<unknown>>>> = {
  browser: async () => (await import("../../docks/browser/focus-browser")).FocusBrowser,
  dashboard: async () =>
    (await import("../../shared/board/document/focus-dashboard")).FocusDashboard,
  desktop: async () => (await import("../../docks/desktop/focus-desktop")).FocusDesktop,
  terminal: async () => (await import("../../docks/terminal/focus-terminal")).FocusTerminal,
};

/**
 * The contents of a window under /focus. FocusDocumentState lies on top of it while it connects,
 * looks for the session, or cannot open. The browser says itself how it is connected.
 */
@Component({
  selector: "openclaw-focus-page",
  imports: [DocumentMessage, RootPart, TranslatePipe],
  template: `
    @if (view; as part) {
      <app-root-part nested [part]="part" />
    } @else if (reached()) {
      <app-document-message
        [message]="'focus.unsupported' | t"
        [actionLabel]="document.offersClose ? ('common.back' | t) : null"
        (action)="document.close()"
      />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusPage {
  readonly routeId = input.required<string>();

  protected readonly document = inject(FocusDocumentService);
  protected readonly view = createView(this.document.target?.kind);
  /** Nothing lies on top any more, so the message is about what the person sees. */
  protected readonly reached = computed(() => this.document.panel()?.available ?? true);
}

function createView(kind = ""): LazyPart<Type<unknown>> | null {
  const load = VIEWS[kind];
  return load ? new LazyPart({ load, reloadsWhenStale: true }) : null;
}
