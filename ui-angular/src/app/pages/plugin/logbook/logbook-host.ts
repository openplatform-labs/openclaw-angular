import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  InjectionToken,
  signal,
  type Type,
} from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { PluginPageOwner } from "@ui/pages/plugin/plugin-page-lifecycle.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { LoadingState } from "../../../shared/ui/loading-state";
import { LazyPart } from "../../../shell/outlet/lazy-part";
import { LogbookConnection } from "./state/logbook-connection";

const TAB = { pluginId: "logbook", id: "logbook" };

/** True for the tab that the Logbook plugin offers, and that the app draws itself. */
export function isLogbookTab(tab: { pluginId: string; id: string } | undefined): boolean {
  return tab?.pluginId === TAB.pluginId && tab.id === TAB.id;
}

export const LOGBOOK_VIEW = new InjectionToken<() => Promise<Type<unknown>>>("LOGBOOK_VIEW", {
  providedIn: "root",
  factory: () => () => import("./logbook").then((module) => module.Logbook),
});

/**
 * Loads the Logbook and gives each gateway connection one of its own, from BundledView in
 * ui/src/pages/plugin/plugin-page.tsx. Show it only while the gateway offers the tab.
 */
@Component({
  selector: "app-logbook-host",
  imports: [LazyViewError, LoadingState, NgComponentOutlet],
  template: `
    @let view = part.state();
    @switch (view.status) {
      @case ("ready") {
        @for (logbook of [{ view: view.value, of: connection() }]; track logbook.of) {
          <ng-container *ngComponentOutlet="logbook.view" />
        }
      }
      @case ("error") {
        <app-lazy-view-error
          [error]="view.error"
          [stale]="view.stale"
          [busy]="view.retrying"
          (retry)="part.retry()"
        />
      }
      @default {
        <app-loading-state />
      }
    }
  `,
  providers: [{ provide: LogbookConnection, useExisting: forwardRef(() => LogbookHost) }],
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookHost extends LogbookConnection {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly revision = signal(0);
  /** Knows when the connection or the address changes. */
  private readonly owner = new PluginPageOwner(
    { pluginId: TAB.pluginId, tabId: TAB.id },
    this.context,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    () => this.revision.update((value) => value + 1),
  );

  protected readonly part = new LazyPart({ load: inject(LOGBOOK_VIEW), reloadsWhenStale: true });
  /** Another object for each connection. */
  protected readonly connection = computed(() => {
    this.revision();
    return this.owner.bundledViewHost;
  });

  constructor() {
    super();
    const stop = this.context.gateway.subscribe(this.owner.update);
    this.owner.update();
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.owner.dispose();
    });
    this.part.open();
  }

  get client(): GatewayBrowserClient | null {
    const { client, phase } = this.context.gateway.snapshot;
    return phase === "connected" ? client : null;
  }

  retired(): Promise<void> {
    return this.owner.actionRetired;
  }
}
