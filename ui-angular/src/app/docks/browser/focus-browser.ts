import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { resolveControlUiAuthToken } from "@ui/app/control-ui-auth.ts";
import { isBrowserPanelAvailable } from "@ui/app/panel-availability.ts";
import {
  type BrowserTabTarget,
  readBrowserTabTarget,
} from "@ui/components/browser/browser-target.ts";
import { GatewayService } from "../../core/gateway/gateway.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ToastHost } from "../../shared/dialogs/toast-host";
import { ConnectingSplash } from "../../shared/ui/loading-state";
import { DocumentMessage } from "../../shell/root/document-message.component";
import { FocusDocumentService } from "../../shell/root/focus-document.service";
import { ReadinessService } from "../../shell/root/readiness.service";
import { ShellRootService } from "../../shell/root/shell-root.service";
import type { BrowserPanelElement, BrowserPanelInputs } from "./browser-panel";
import { BrowserPanelHost } from "./browser-panel-host";

/**
 * The window of /focus/browser, with the one tab that its address names. The panel stays while the
 * connection comes back, below a splash or a message.
 */
@Component({
  selector: "app-focus-browser",
  imports: [BrowserPanelHost, ConnectingSplash, DocumentMessage, ToastHost, TranslatePipe],
  template: `
    <openclaw-browser-panel [hidden]="!available()" [inputs]="inputs" [mounted]="mounted" />
    @switch (cover()) {
      @case ("connecting") {
        <app-connecting-splash [status]="root.startupStatus() ?? undefined" />
      }
      @case ("unavailable") {
        <app-document-message
          role="status"
          [message]="(tab ? 'browser.unavailable' : 'focus.unsupported') | t"
          [actionLabel]="document.offersClose ? ('common.back' | t) : null"
          (action)="document.close()"
        />
      }
    }
    <openclaw-toast-host />
  `,
  styles: `
    :host {
      display: block;
      height: 100dvh;
    }

    openclaw-browser-panel {
      height: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusBrowser {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = inject(GatewayService);
  private readonly readiness = inject(ReadinessService);
  protected readonly document = inject(FocusDocumentService);
  protected readonly root = inject(ShellRootService);

  private readonly target =
    this.document.target?.kind === "browser" ? this.document.target : undefined;
  /** Undefined for an address that names no tab, which anybody can write. */
  protected readonly tab = readBrowserTabTarget(this.target?.tab);
  private readonly sessionTabs: BrowserTabTarget[] = this.tab ? [this.tab] : [];
  private readonly connected = computed(() => this.gateway.snapshot().phase === "connected");
  protected readonly available = computed(
    () => this.tab !== undefined && isBrowserPanelAvailable(this.gateway.snapshot()),
  );
  protected readonly cover = computed(() => {
    const failed = this.gateway.snapshot().lastError !== null;
    if (!this.connected() && !failed) {
      return "connecting";
    }
    return this.available() ? null : "unavailable";
  });

  protected readonly inputs = this.createInputs();
  protected readonly mounted = (_panel: BrowserPanelElement) => {
    this.readiness.invalidate();
    return () => this.readiness.invalidate();
  };

  private createInputs(): BrowserPanelInputs {
    const { context, gateway, connected, available, sessionTabs, tab } = this;
    return {
      embedded: true,
      presented: true,
      sessionKey: this.target?.sessionKey,
      sessionTabs,
      fixedTab: tab,
      resourceBasePath: context.resourceBasePath,
      get client() {
        return connected() ? gateway.snapshot().client : null;
      },
      get available() {
        return available();
      },
      get remoteAvailable() {
        return available();
      },
      get authToken() {
        const { hello } = gateway.snapshot();
        const { token, password } = context.gateway.connection;
        return resolveControlUiAuthToken({ hello, settings: { token }, password });
      },
    };
  }
}
