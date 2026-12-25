import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import trash from "@carbon/icons/es/trash-can/16.js";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import {
  Menu,
  MenuBody,
  type MenuEntry,
  type MenuItemContext,
} from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { IconButton } from "../../../shared/ui/icon-button";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { Spinner } from "../../../shared/ui/spinner";
import { createDefaultAgentAction } from "../state/agent-sections";
import { AgentsPageService } from "../state/agents-page.service";
import { createSettledRead } from "../state/settled-read";

registerEnglishCatalog(registerSettingsEnglish);

/** Refresh, "New agent" and the menu of the open agent. A phone has all of it in the menu. */
@Component({
  selector: "app-agents-page-actions",
  imports: [
    CdsButton,
    FloatingHeaderActions,
    IconButton,
    Menu,
    MenuBody,
    MenuTrigger,
    RefreshButton,
    Spinner,
    TranslatePipe,
  ],
  template: `
    @if (!phone()) {
      <app-refresh-button
        class="agents-refresh-btn"
        [label]="'common.refresh' | t"
        [busy]="loading()"
        (refresh)="page().onRefresh()"
      />
      @if (page().access.canCreateAgent) {
        <cds-button
          class="agents-create-btn"
          kind="tertiary"
          size="sm"
          [disabled]="loading()"
          (click)="create()"
          >{{ "custodian.newAgent" | t }}</cds-button
        >
      }
    }
    @if (agentId() !== null || phone()) {
      <app-floating-header-actions>
        <button
          appIconButton
          appMenuTriggerFocus="trigger"
          class="agents-page-menu__trigger"
          [appMenuTrigger]="menu"
          [busy]="page().deletingAgent"
          [icon]="page().deletingAgent ? undefined : more"
          [label]="'browser.moreActions' | t"
          [size]="phone() ? 36 : 32"
        >
          <app-spinner [size]="14" />
        </button>
        <app-menu
          #menu
          panelClass="agents-page-menu"
          placement="bottom-end"
          [label]="'browser.moreActions' | t"
          [items]="items"
          (beforeShow)="service.forgetCopy()"
          (itemSelect)="run($event.detail.id)"
        >
          <ng-template appMenuBody>
            <div #toastAnchor aria-hidden="true" class="toast-anchor"></div>
          </ng-template>
        </app-menu>
      </app-floating-header-actions>
    }
    <ng-template #copyLabel>
      <span role="status">{{ (service.idCopied() ? "common.copied" : "agents.copyId") | t }}</span>
    </ng-template>
    <ng-template #deleting><app-spinner [size]="14" /></ng-template>
  `,
  host: { class: "agents-toolbar-actions" },
  styles: `
    :host {
      --icon-button-radius: var(--field-radius);

      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
      justify-content: flex-end;
    }

    .toast-anchor {
      position: absolute;
      inset-block-start: 100%;
      inset-inline: 0;
      pointer-events: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentsPageActions {
  protected readonly service = inject(AgentsPageService);
  protected readonly page = this.service.view;
  protected readonly phone = mediaQuery(NARROW);
  protected readonly more = more;
  private readonly roster = createSettledRead(() => this.page().listRead);
  protected readonly loading = computed(() => this.roster().pending);
  private readonly defaultAgent = createDefaultAgentAction(this.page);
  protected readonly agentId = computed(() => {
    const { readData, selectedAgentId } = this.page();
    const agent = readData().agentsList?.agents.find(({ id }) => id === selectedAgentId);
    return agent && agent.kind !== "system" ? agent.id : null;
  });

  private readonly copyLabel = viewChild.required<TemplateRef<MenuItemContext>>("copyLabel");
  private readonly deleting = viewChild.required<TemplateRef<MenuItemContext>>("deleting");
  private readonly toastAnchor = viewChild<ElementRef<HTMLElement>>("toastAnchor");

  protected readonly items = computed((): MenuEntry[] => {
    const { access, deletingAgent, pinnedAgentIds } = this.page();
    const agentId = this.agentId();
    const phone = this.phone();
    const loading = this.loading();
    const entries: MenuEntry[] = [];
    if (phone && access.canCreateAgent) {
      entries.push({ id: "create", label: t("custodian.newAgent"), disabled: loading });
    }
    if (agentId !== null) {
      entries.push({
        id: "copy",
        label: t("agents.copyId"),
        content: this.copyLabel(),
        closeOnSelect: false,
      });
      if (access.canUpdateConfig) {
        entries.push({
          id: "default",
          label: this.defaultAgent.label(),
          disabled: !this.defaultAgent.enabled(),
        });
      }
      entries.push({
        id: "pin",
        label: t(
          pinnedAgentIds.includes(agentId) ? "agents.unpinFromSwitcher" : "agents.pinToSwitcher",
        ),
      });
      if (access.canDeleteAgent) {
        entries.push({
          id: "delete",
          label: t("common.delete"),
          icon: deletingAgent ? this.deleting() : trash,
          variant: "danger",
          disabled: deletingAgent,
          attributes: { "aria-busy": deletingAgent ? "true" : undefined },
        });
      }
    }
    if (phone) {
      entries.push({
        id: "refresh",
        label: t(loading ? "common.loading" : "common.refresh"),
        disabled: loading,
      });
    }
    return entries;
  });

  protected create(): void {
    if (!this.loading()) {
      this.page().onCreateAgent();
    }
  }

  protected run(id: string): void {
    const page = this.page();
    if (id === "create") {
      this.create();
    } else if (id === "refresh") {
      page.onRefresh();
    }
    const agentId = this.agentId();
    if (agentId === null) {
      return;
    }
    if (id === "copy") {
      void this.service.copyAgentId(this.toastAnchor()?.nativeElement);
    } else if (id === "default") {
      void this.defaultAgent.setDefault();
    } else if (id === "pin") {
      page.onTogglePinnedAgent(agentId);
    } else if (id === "delete") {
      page.onDeleteAgent(agentId);
    }
  }
}
