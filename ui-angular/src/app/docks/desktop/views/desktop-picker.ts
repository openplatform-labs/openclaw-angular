import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import { desktopSourceForEnvironment } from "@ui/components/desktop/desktop-source.ts";
import { useSessionPanelRailStyles } from "../../../chat/side-panel/files/side-file-styles";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { MiddleTruncated, splitEnd } from "../../../shared/ui/middle-truncated";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { createAttachedSessionNames } from "./attached-session-names";
import { DesktopHostSetupNotice } from "./desktop-host-setup";
import { DesktopOpenWindow } from "./desktop-open-window";
import { DesktopStatusSurface } from "./desktop-status-surface";
import { createReturningFocus, retainContentFocus } from "./retain-content-focus";

/**
 * The machines whose screen can be shown. In a chat pane the panel looks for the machine of the
 * session instead, and shows only that search and its result.
 */
@Component({
  selector: "app-desktop-picker",
  imports: [
    Button,
    DesktopHostSetupNotice,
    DesktopOpenWindow,
    DesktopStatusSurface,
    MiddleTruncated,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TranslatePipe,
  ],
  templateUrl: "./desktop-picker.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopPicker {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  private readonly i18n = inject(I18nService);
  protected readonly icons = DESKTOP_ICONS;
  protected readonly sessionName = createAttachedSessionNames(this.panel.inputs.client);

  protected readonly picker = computed(() => this.panel.view().content.picker);
  protected readonly loading = computed(() => this.panel.view().content.loading);
  private readonly keepFocus = createReturningFocus(() => !this.loading());
  protected readonly openWindowHref = computed(() =>
    this.shown.desktop() ? this.shown.openWindowHref() : undefined,
  );
  protected readonly rows = computed(() => {
    const rows = this.picker().environments.map((environment) => ({
      environment,
      name: this.nameOf(environment),
    }));
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const { name } of rows) {
      (seen.has(name) ? repeated : seen).add(name);
    }
    return rows.map(({ environment, name }) => ({
      id: environment.id,
      label: splitEnd(name),
      /** Tells machines with the same name apart. */
      qualifier:
        repeated.has(name) && name !== environment.id ? splitEnd(environment.id) : undefined,
      status: environment.worker?.state ?? environment.status,
      sessions: environment.worker?.attachedSessionIds ?? [],
    }));
  });

  constructor() {
    useSessionPanelRailStyles();
  }

  protected refreshList(event: Event): void {
    this.keepFocus(event);
    this.picker().onRefresh();
  }

  protected connect(event: Event, id: string): void {
    retainContentFocus(event);
    this.picker().onConnect(id);
  }

  /** One button for both, so that it keeps the focus while the search ends. */
  protected retryOrDisconnect(): void {
    if (this.loading()) {
      this.picker().onDisconnect();
    } else {
      this.picker().onRefresh();
    }
  }

  private nameOf(environment: EnvironmentSummary): string {
    const label = environment.label?.trim();
    if (desktopSourceForEnvironment(environment).kind === "host") {
      return this.shown.desktop() && label ? label : this.i18n.t("desktop.thisMachine");
    }
    return label && environment.id !== `node:${label}` ? label : environment.id;
  }
}
