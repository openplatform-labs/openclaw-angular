import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import type { CronCompactJob } from "@ui/api/types.ts";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { readGatewayOperatorAccess } from "@ui/app/operator-access.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { resolveSessionNavigationAgentId } from "@ui/lib/sessions/route-navigation.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  createSectionItemsSource,
  sectionLocation,
} from "../../../core/navigation/section-navigation";
import { storeSignal } from "../../../core/state/store-signal";
import {
  AutomationRowMenu,
  type AutomationMenuPoint,
} from "../../../shared/cards/automation-row-menu";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SidebarNavLink } from "../frame/sidebar-nav-link";
import { SidebarViewLoading } from "../frame/sidebar-view-boundary";
import { SidebarListGroup } from "../sessions/sidebar-list-group";
import {
  automationFailed,
  automationGroupLabel,
  automationName,
  automationNeedsAttention,
  filterAutomations,
  SIDEBAR_AUTOMATION_GROUPS,
  type SidebarAutomationGroup,
} from "./automation-presentation";
import { createCronInventory } from "./cron-inventory";
import { SidebarAutomationRow } from "./sidebar-automation-row";
import {
  ownerReader,
  type SidebarNavigationOwner,
  type SidebarViewHost,
} from "./sidebar-view-host";
import { automationsFilter } from "./substitutes/automations-filter";

/** The automations, by what they need from the reader, with the menu of each. */
@Component({
  selector: "app-sidebar-automations",
  imports: [
    AutomationRowMenu,
    Button,
    InlineAlert,
    SidebarAutomationRow,
    SidebarListGroup,
    SidebarNavLink,
    SidebarViewLoading,
    TranslatePipe,
  ],
  template: `
    <nav class="sidebar-automations" [attr.aria-label]="'tabs.cron' | t">
      @if (inventory(); as loaded) {
        @if (loaded.error; as error) {
          <app-inline-alert compact tone="danger">
            {{ error }}
            <button appButton data-alert-action kind="ghost" (click)="retry()">
              {{ "common.retry" | t }}
            </button>
          </app-inline-alert>
        }
        @if (canAdmin()) {
          <a
            appSidebarNavLink
            class="sidebar-automations__new"
            icon="plus"
            [href]="path() + '?new'"
            [label]="'cron.list.newTask' | t"
            (navigate)="open('?new')"
          ></a>
        }
        <a
          appSidebarNavLink
          icon="activity"
          [href]="path() + '?activity'"
          [label]="'cron.list.runHistory' | t"
          [active]="opened().activity"
          (navigate)="open('?activity')"
        ></a>
        @for (group of groups(); track group.name) {
          <app-sidebar-list-group
            [label]="group.label"
            [open]="group.open"
            (toggle)="setOpen(group.name, !group.open)"
          >
            @if (group.name === "results") {
              <span indicator class="sidebar-session-group-count">{{ group.jobs.length }}</span>
            } @else if (group.failed; as failed) {
              <a
                indicator
                class="sidebar-session-group-status"
                [attr.href]="hrefOf(failed.id)"
                [attr.aria-label]="failed.label"
                [attr.title]="failed.label"
                (click)="openFailed($event, group.name, failed.id)"
              >
                <span
                  class="sidebar-session-group-attention sidebar-session-group-attention--danger"
                  aria-hidden="true"
                ></span>
              </a>
            }
            @if (group.open) {
              @for (job of group.jobs; track job.id) {
                <app-sidebar-automation-row
                  [job]="job"
                  [group]="group.name"
                  [href]="hrefOf(job.id)"
                  [current]="opened().job === job.id"
                  [menuOpen]="menu()?.id === job.id"
                  (navigate)="open(searchOf(job.id))"
                  (menuChange)="menu.set($event)"
                />
              }
            }
          </app-sidebar-list-group>
        }
        <app-automation-row-menu
          [(point)]="menu"
          [job]="menuJob()"
          [currentJob]="findJob"
          [unread]="menuUnread()"
          (navigate)="open($event)"
          (removed)="leave($event)"
        />
      } @else {
        <app-sidebar-view-loading />
      }
    </nav>
  `,
  styleUrls: ["./styles/automations.css", "./styles/group-indicator.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAutomations {
  readonly host = input.required<SidebarViewHost<SidebarNavigationOwner>>();

  private readonly source = createCronInventory();
  private readonly app = this.source.app;
  protected readonly inventory = this.source.inventory;
  protected readonly retry = this.source.retry;

  protected readonly menu = signal<AutomationMenuPoint | null>(null);
  private readonly read = ownerReader(this.host, () => undefined);
  private readonly shownRoute = this.read((owner) => owner.activeRouteId);
  protected readonly path = this.read(({ basePath }) => pathForRoute("cron", basePath));

  private readonly agents = storeSignal(this.app.agents, () => this.app.agents.state);
  private readonly selectedAgent = storeSignal(
    this.app.agentSelection,
    () => this.app.agentSelection.state,
  );
  private readonly gateway = storeSignal(this.app.gateway, () => this.app.gateway.snapshot);
  private readonly attention = storeSignal(this.app.sidebarAttention, () => ({
    isRead: (job: CronCompactJob) =>
      job.lastMeaningfulResult === undefined ||
      this.app.sidebarAttention.isAutomationResultRead(job.id, job.lastMeaningfulResult.atMs),
  }));
  protected readonly canAdmin = computed(() => readGatewayOperatorAccess(this.gateway()).canAdmin);

  private readonly scoped = computed(() => {
    const filtered = automationsFilter().agentId;
    const { agentsList } = this.agents();
    this.selectedAgent();
    this.gateway();
    const jobs = this.inventory()?.jobs ?? [];
    if (filtered === null) {
      return jobs;
    }
    const agentId = normalizeAgentId(filtered ?? resolveSessionNavigationAgentId(this.app));
    return jobs.filter(
      (job) => normalizeAgentId(job.agentId ?? agentsList?.defaultId ?? agentId) === agentId,
    );
  });
  private readonly shown = computed(() => filterAutomations(this.scoped(), automationsFilter()));

  protected readonly opened = computed(() => {
    const search = sectionLocation(this.app.gateway, "automations")?.options.search ?? "";
    this.gateway();
    const params = new URLSearchParams(search);
    const current = this.shownRoute() === "cron";
    return {
      job: current ? params.get("job") : null,
      activity: current && params.has("activity"),
    };
  });

  private readonly openGroups = signal<ReadonlySet<SidebarAutomationGroup>>(
    new Set(["attention", "results", "active"]),
  );
  /** The group that the filter asks for opens, whatever was chosen for it before. */
  private readonly filteredOpen = linkedSignal({
    source: () => automationsFilter().status,
    computation: () => true,
  });
  protected readonly groups = computed(() => {
    const { status } = automationsFilter();
    const jobs = Object.groupBy(this.shown(), (job): SidebarAutomationGroup | "hidden" => {
      const group = job.enabled ? "active" : job.oneShotEnded ? "history" : "paused";
      if (status !== "all" && status !== group) {
        return "hidden";
      }
      if (group !== "history" && automationNeedsAttention(job)) {
        return "attention";
      }
      return this.unread(job) ? "results" : group;
    });
    return SIDEBAR_AUTOMATION_GROUPS.flatMap((name) => {
      const rows = jobs[name] ?? [];
      const failed = name === "attention" ? undefined : rows.find(automationFailed);
      return rows.length > 0
        ? {
            name,
            label: automationGroupLabel(name),
            jobs: rows,
            open: name === status ? this.filteredOpen() : this.openGroups().has(name),
            failed: failed && {
              id: failed.id,
              label: `${t("common.failed")} · ${automationName(failed)}`,
            },
          }
        : [];
    });
  });

  protected readonly menuJob = computed(() => {
    const id = this.menu()?.id;
    return this.shown().find((job) => job.id === id);
  });
  protected readonly menuUnread = computed(() => {
    const job = this.menuJob();
    return job !== undefined && this.unread(job);
  });

  constructor() {
    createSectionItemsSource("automations", () => {
      const loaded = this.inventory();
      return (
        loaded &&
        (Boolean(loaded.error) ||
          typeof automationsFilter().agentId === "string" ||
          this.scoped().length > 0)
      );
    });
  }

  protected readonly searchOf = (id: string) => `?job=${encodeURIComponent(id)}`;
  protected readonly hrefOf = (id: string) => `${this.path()}${this.searchOf(id)}`;
  protected readonly findJob = (id: string) => this.inventory()?.jobs.find((job) => job.id === id);

  protected open(search: string): void {
    this.host().owner.onNavigate?.("cron", { search });
  }

  protected setOpen(group: SidebarAutomationGroup, open: boolean): void {
    if (automationsFilter().status === group) {
      this.filteredOpen.set(open);
      return;
    }
    this.openGroups.update((groups) => {
      const next = new Set(groups);
      if (open) {
        next.add(group);
      } else {
        next.delete(group);
      }
      return next;
    });
  }

  protected openFailed(event: MouseEvent, group: SidebarAutomationGroup, id: string): void {
    handleNavigationClick(event, () => {
      this.setOpen(group, true);
      this.open(this.searchOf(id));
    });
  }

  /** The page of a removed automation has nothing left to show. */
  protected leave(id: string): void {
    const search = sectionLocation(this.app.gateway, "automations")?.options.search;
    if (new URLSearchParams(search ?? "").get("job") === id) {
      this.open("?activity");
    }
  }

  private unread(job: CronCompactJob): boolean {
    return !automationNeedsAttention(job) && !this.attention().isRead(job);
  }
}
