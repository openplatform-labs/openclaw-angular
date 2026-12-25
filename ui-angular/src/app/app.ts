import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  inject,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "./core/i18n/translate.pipe";
import { TooltipProvider } from "./shared/floating/tooltip-provider";
import { ShellHosts } from "./shell/hosts/shell-hosts.component";
import { LazyPart } from "./shell/outlet/lazy-part";
import { DocumentMessage } from "./shell/root/document-message.component";
import { DocumentPage } from "./shell/root/document-page.component";
import { DocumentPageService } from "./shell/root/document-page.service";
import { FocusDocumentService } from "./shell/root/focus-document.service";
import { ReadinessService, type ReadinessTerminal } from "./shell/root/readiness.service";
import { connectRootDocument } from "./shell/root/root-document";
import { RootPart } from "./shell/root/root-part.component";
import { ShellRootService } from "./shell/root/shell-root.service";

/**
 * Shows what ShellRootService selects: the shell, a document without a shell, or the login page.
 * The dialogs lie on top of each of them. Everything here is in the initial bundle, so a view that
 * needs more than text and a button belongs into a LazyPart.
 */
@Component({
  selector: "app-root",
  imports: [DocumentMessage, DocumentPage, RootPart, ShellHosts, TooltipProvider, TranslatePipe],
  template: `
    <openclaw-tooltip-provider>
      @let view = root.view();
      @switch (view.kind) {
        @case ("shell") {
          <app-root-part [part]="shell" />
        }
        @case ("approval-blocked") {}
        @case ("login") {
          <main #login tabindex="-1">
            <app-root-part nested [part]="loginPage" />
          </main>
        }
        @case ("no-access") {
          <main tabindex="-1">
            <app-root-part nested [part]="noAccess" />
          </main>
        }
        @case ("focus-unsupported") {
          <main tabindex="-1">
            <app-document-message
              [message]="'focus.unsupported' | t"
              [actionLabel]="focusDocument.offersClose ? ('common.back' | t) : null"
              (action)="focusDocument.close()"
            />
          </main>
        }
        @default {
          <main tabindex="-1">
            @if (focusDocument.target) {
              <app-root-part nested [part]="focusState" />
            }
            <app-document-page />
          </main>
        }
      }
      <openclaw-shell-hosts />
    </openclaw-tooltip-provider>
  `,
  // openclaw-app in ui/src/styles/base.css. The page itself does not scroll, so its parts have to.
  styles: `
    :host {
      position: relative;
      z-index: 1;
      display: block;
      height: var(--shell-canvas-height);
      padding: var(--safe-area-top) var(--safe-area-right) var(--shell-safe-area-bottom)
        var(--safe-area-left);
    }

    main {
      height: 100%;
      overflow: auto;

      &:focus {
        outline: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly root = inject(ShellRootService);
  protected readonly focusDocument = inject(FocusDocumentService);
  protected readonly shell = new LazyPart({
    load: async () => (await import("./shell/app-shell.component")).AppShell,
    reloadsWhenStale: true,
  });
  protected readonly loginPage = new LazyPart({
    load: async () => (await import("./shell/login/login-view")).LoginView,
    reloadsWhenStale: true,
  });
  protected readonly noAccess = new LazyPart({
    load: async () => (await import("./shell/root/no-access.component")).NoAccess,
    reloadsWhenStale: true,
  });
  protected readonly focusState = new LazyPart({
    load: async () =>
      (await import("./shell/root/focus-document-state.component")).FocusDocumentState,
    reloadsWhenStale: true,
  });
  private readonly login = viewChild<ElementRef<HTMLElement>>("login");

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const injector = inject(EnvironmentInjector);
    inject(DocumentPageService);
    inject(ReadinessService).connect(host, {
      login: () => this.login()?.nativeElement,
      // Only in /focus/terminal; the shell reports its own.
      terminal: () => host.querySelector<ReadinessTerminal>("openclaw-terminal-panel") ?? undefined,
    });
    void this.focusDocument.loadDashboard();
    afterNextRender(() => connectRootDocument(host, destroyRef, injector));
  }
}
