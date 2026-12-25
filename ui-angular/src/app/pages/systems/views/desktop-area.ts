import { NgComponentOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { Spinner } from "../../../shared/ui/spinner";
import { LazyPart } from "../../../shell/outlet/lazy-part";
import { type SystemsDesktopPanel, SystemsStore } from "../state/systems.store";
import { SYSTEMS_DESKTOP_VIEW } from "./desktop-slot";

/** The screen of the selected machine. Mounted only while it is shown, because it connects. */
@Component({
  selector: "app-systems-desktop-area",
  imports: [LazyViewError, NgComponentOutlet, Spinner, TranslatePipe],
  template: `
    @let part = panel.state();
    @switch (part.status) {
      @case ("ready") {
        <ng-container [ngComponentOutlet]="part.value" [ngComponentOutletInputs]="inputs()" />
      }
      @case ("error") {
        <app-lazy-view-error
          [error]="part.error"
          [stale]="part.stale"
          [busy]="part.retrying"
          (retry)="panel.retry()"
        />
      }
      @default {
        <span class="loading" role="status">
          <app-spinner [size]="16" />{{ "common.loading" | t }}
        </span>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      min-height: min(68vh, 720px);
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    /* The view that the outlet puts here. */
    :host > ::ng-deep * {
      flex: 1;
      min-width: 0;
    }

    .loading {
      display: flex;
      gap: 8px;
      align-items: center;
      justify-content: center;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  host: { class: "systems-desktop" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsDesktopArea {
  private readonly store = inject(SystemsStore);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly load = inject(SYSTEMS_DESKTOP_VIEW);
  private readonly outlet = viewChild<NgComponentOutlet<SystemsDesktopPanel>>(NgComponentOutlet);

  protected readonly panel = new LazyPart({
    load: async () => {
      if (!this.load) {
        throw new Error("The remote desktop panel is not available in this build.");
      }
      return this.load();
    },
  });
  protected readonly inputs = computed(() => ({
    embedded: true,
    client: this.store.client(),
    available: this.store.desktopAvailable(),
    presented: this.store.presented(),
    workspaceControls: true,
    suppliedEnvironments: this.store.inventory()?.environments ?? [],
    requestedSource: this.store.selectedId(),
    basePath: this.context.basePath,
  }));

  constructor() {
    this.panel.open();
    afterRenderEffect((onCleanup) => {
      const view = this.panel.state().status === "ready" && this.outlet()?.componentInstance;
      if (view) {
        onCleanup(this.store.attachDesktopPanel(view));
      }
    });
  }
}
