import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { registerAgentCreationEnglish } from "@ui/i18n/locales/en-agent-creation.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ToastService } from "../../../core/toasts/toast.service";
import {
  AgentCreateDialog,
  type NewAgentIdentity,
} from "../../../shared/identity/agent-create-dialog";
import type { SidebarHost } from "../frame/sidebar-context";
import { menusController } from "./sidebar-menus";

registerEnglishCatalog(registerAgentCreationEnglish);

/** Asks for a new agent and creates it. Open as long as it exists. */
@Component({
  selector: "app-sidebar-create-agent",
  imports: [AgentCreateDialog],
  template: `
    <openclaw-agent-create-dialog
      [browsable]="browsable()"
      (dismissed)="menus().closeAgentCreateDialog()"
      (browseTemplates)="browse()"
      (create)="create($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCreateAgent {
  readonly host = input.required<SidebarHost>();

  protected readonly menus = computed(() => menusController(this.host()));
  protected readonly browsable = computed(() => this.menus().isRouteEnabled("templates"));
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly toasts = inject(ToastService);

  protected browse(): void {
    this.menus().closeAgentCreateDialog();
    this.host().owner.onNavigate?.("templates");
  }

  protected async create(identity: NewAgentIdentity): Promise<void> {
    this.menus().closeAgentCreateDialog();
    const { context, toasts } = this;
    try {
      const { createApplicationAgent } = await retryControlUiImport(
        () => import("@ui/app/create-agent.ts"),
      );
      await createApplicationAgent(context, identity);
    } catch (error) {
      toasts.show({
        severity: "error",
        message: t("agentChip.creationFailed", { error: formatUiError(error) }),
        durationMs: 12_000,
      });
    }
  }
}
