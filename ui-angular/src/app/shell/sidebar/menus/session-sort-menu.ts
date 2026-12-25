import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import {
  DEFAULT_SIDEBAR_SESSION_SORT_MODE,
  SIDEBAR_SESSION_SORT_OPTIONS,
  SIDEBAR_SESSION_STATUS_OPTIONS,
  type SidebarSessionStatusFilter,
} from "@ui/components/app-sidebar-session-types.ts";
import {
  setSessionsGrouping,
  setSessionsShowCron,
  setSessionsShowPreview,
  setSessionsShowSystem,
  setSessionsStatusFilter,
} from "@ui/components/session-organizer-menu.runtime.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { SETTINGS_ROUTE_TARGETS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { iconFor } from "../../../shared/ui/icons";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import type { SidebarHost } from "../frame/sidebar-context";
import { SidebarSessionFilterPopover } from "../sessions/sidebar-session-filter-popover";
import { ownerReader } from "../views/sidebar-view-host";
import { menusController } from "./sidebar-menus";

registerEnglishCatalog(registerSessionMenuEnglish);

const GROUPING_OPTIONS = [
  { mode: "category", labelKey: "sessionsView.groupByCategory" },
  { mode: "project", labelKey: "chat.sidebar.catalogGroupByProject" },
  { mode: "person", labelKey: "sessionsView.groupByPerson" },
  { mode: "none", labelKey: "sessionsView.groupByNone" },
] as const;
const EMPTY_GROUPS_OPTIONS = [
  { mode: "filtering", labelKey: "sessionsView.emptyGroupsWhenFiltering" },
  { mode: "always", labelKey: "sessionsView.emptyGroupsAlways" },
  { mode: "never", labelKey: "sessionsView.emptyGroupsNever" },
] as const;

type SwitchRow = {
  readonly kind: "switch";
  readonly id: string;
  readonly label: string;
  readonly checked: boolean;
  readonly change: (checked: boolean) => void;
};
type PickerRow = {
  readonly kind: "picker";
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly change: (value: string) => void;
};

/** A row that is a switch. */
@Component({
  selector: "button[appSidebarMenuSwitch]",
  imports: [SwitchIndicator],
  template: `
    <span>{{ label() }}</span>
    <app-switch-indicator [checked]="checked()" />
  `,
  host: {
    type: "button",
    role: "switch",
    class: "sidebar-session-menu-switch",
    "[attr.aria-checked]": "checked()",
    "(click)": "checkedChange.emit(!checked())",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMenuSwitch {
  readonly label = input.required<string>();
  readonly checked = input.required<boolean>();
  readonly checkedChange = output<boolean>();
}

/** Which sessions the list shows, in which groups and in which order. */
@Component({
  selector: "app-sidebar-session-sort-menu",
  imports: [
    IconDirective,
    MenuHeading,
    SelectPicker,
    SettingsSegmentedButtons,
    SidebarSessionFilterPopover,
    SidebarMenuSwitch,
    TranslatePipe,
  ],
  templateUrl: "./session-sort-menu.html",
  styleUrl: "./styles/session-sort-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSessionSortMenu {
  readonly host = input.required<SidebarHost>();

  protected readonly menus = computed(() => menusController(this.host()));
  /** On a small screen the choices of a picker take the place of the panel. */
  protected readonly sheet = isMobileNavLayout();
  protected readonly icons = { sessions: iconFor("messageCircle"), sources: iconFor("settings") };
  private readonly status = viewChild<unknown, ElementRef<HTMLElement>>("status", {
    read: ElementRef,
  });

  private readonly read = ownerReader(this.host, () => undefined);
  protected readonly view = this.read((owner) => ({
    basePath: owner.basePath,
    status: owner.sessionsStatusFilter,
    cron: owner.sessionsShowCron,
    system: owner.sessionsShowSystem,
    preview: owner.sessionsShowPreview,
    /** The sessions of all agents have the agents as their groups. */
    roster: owner.sidebarAgentsMode === "roster",
    grouping: owner.effectiveSessionsGrouping(),
    nested: owner.sessionsNestProjectGroups,
    sort: owner.effectiveSessionSortMode(),
    sortByPeople: owner.sessionPeopleSortAvailable(),
    emptyGroups: owner.sessionsEmptyGroupsMode,
  }));
  protected readonly changed = computed(() => {
    const view = this.view();
    return (
      view.status !== "active" ||
      view.cron ||
      view.system ||
      view.preview ||
      view.sort !== DEFAULT_SIDEBAR_SESSION_SORT_MODE ||
      (!view.roster && (view.grouping !== "category" || view.emptyGroups !== "filtering"))
    );
  });
  protected readonly statusOptions = computed(() =>
    SIDEBAR_SESSION_STATUS_OPTIONS.map((value) => {
      const label = t(value === "active" ? "common.active" : `sessionsView.${value}`);
      return { value, label, title: label };
    }),
  );

  protected readonly filterRows = computed((): SwitchRow[] => {
    const { cron, system } = this.view();
    const organizer = this.owner.sessionOrganizer;
    return [
      switchRow("cron", "sessionsView.showCronSessions", cron, (show) =>
        setSessionsShowCron(organizer, show),
      ),
      switchRow("system", "sessionsView.showSystemSessions", system, (show) =>
        setSessionsShowSystem(organizer, show),
      ),
    ];
  });
  protected readonly displayRows = computed((): (SwitchRow | PickerRow)[] => {
    const view = this.view();
    const { owner } = this;
    const organizer = owner.sessionOrganizer;
    const sortOptions = SIDEBAR_SESSION_SORT_OPTIONS.filter(
      ({ mode }) => mode !== "people" || view.sortByPeople,
    );
    const group = pickerRow(
      "group",
      "sessionsView.groupBy",
      view.grouping,
      GROUPING_OPTIONS,
      (mode) => setSessionsGrouping(organizer, mode),
    );
    const nested = switchRow(
      "project-groups",
      "sessionsView.nestCustomGroups",
      view.nested,
      (enabled) => owner.setSessionsNestProjectGroups(enabled),
    );
    const sort = pickerRow("sort", "chat.sidebar.sortBy", view.sort, sortOptions, (mode) =>
      owner.setSessionSortMode(mode),
    );
    const empty = pickerRow(
      "empty",
      "sessionsView.hideEmptyGroups",
      view.emptyGroups,
      EMPTY_GROUPS_OPTIONS,
      (mode) => {
        // This menu may have closed while the list of the picker was still there.
        if (this.menus().sessionSortMenuPosition) {
          owner.setSessionsEmptyGroupsMode(mode);
        }
      },
    );
    const preview = switchRow("preview", "sessionsView.showSessionPreview", view.preview, (show) =>
      setSessionsShowPreview(organizer, show),
    );
    return view.roster
      ? [sort, preview]
      : [group, ...(view.grouping === "project" ? [nested] : []), sort, empty, preview];
  });
  protected readonly links = computed(() => {
    const { basePath } = this.view();
    const { routeId, search, hash } = SETTINGS_ROUTE_TARGETS.sessionSources;
    return {
      sessions: pathForRoute("sessions", basePath),
      sources: pathForRoute(routeId, basePath) + search + hash,
    };
  });

  /** The status that is chosen. */
  protected readonly initialFocus = () =>
    this.status()?.nativeElement.querySelector<HTMLElement>('button[aria-pressed="true"]') ??
    undefined;

  private get owner() {
    return this.host().owner;
  }

  protected setStatus(status: SidebarSessionStatusFilter): void {
    setSessionsStatusFilter(this.owner.sessionOrganizer, status);
  }

  protected reset(): void {
    // The button goes away.
    this.status()?.nativeElement.querySelector("button")?.focus();
    const { owner } = this;
    const { sessionOrganizer } = owner;
    setSessionsStatusFilter(sessionOrganizer, "active");
    setSessionsShowCron(sessionOrganizer, false);
    setSessionsShowSystem(sessionOrganizer, false);
    setSessionsShowPreview(sessionOrganizer, false);
    owner.setSessionSortMode(DEFAULT_SIDEBAR_SESSION_SORT_MODE);
    if (owner.sidebarAgentsMode === "roster") {
      return;
    }
    if (owner.effectiveSessionsGrouping() === "project") {
      owner.setSessionsNestProjectGroups(false);
    }
    if (owner.effectiveSessionsGrouping() !== "category") {
      setSessionsGrouping(sessionOrganizer, "category");
    }
    owner.setSessionsEmptyGroupsMode("filtering");
  }

  protected openSessions(event: MouseEvent): void {
    handleNavigationClick(event, () => {
      this.menus().closePositionedMenu("sessionSort");
      this.owner.onNavigate?.("sessions");
    });
  }

  protected openSources(event: MouseEvent): void {
    const { routeId, search, hash } = SETTINGS_ROUTE_TARGETS.sessionSources;
    handleNavigationClick(event, () => {
      this.menus().closePositionedMenu("sessionSort");
      this.owner.onNavigate?.(routeId, { search, hash });
    });
  }
}

function switchRow(
  id: string,
  labelKey: string,
  checked: boolean,
  change: (checked: boolean) => void,
): SwitchRow {
  return { kind: "switch", id: `sidebar-sessions-${id}`, label: t(labelKey), checked, change };
}

function pickerRow<Mode extends string>(
  id: string,
  labelKey: string,
  value: Mode,
  choices: readonly { readonly mode: Mode; readonly labelKey: string }[],
  change: (mode: Mode) => void,
): PickerRow {
  return {
    kind: "picker",
    id: `sidebar-sessions-${id}`,
    label: t(labelKey),
    value,
    options: choices.map((choice) => ({ value: choice.mode, label: t(choice.labelKey) })),
    change: (next) => {
      const choice = choices.find(({ mode }) => mode === next);
      if (choice) {
        change(choice.mode);
      }
    },
  };
}
