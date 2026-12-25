import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { shortenHomePath } from "@ui/lib/path-display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { type ProjectRecord, ProjectsState } from "../state/projects-state.service";

@Component({
  selector: "app-project-row",
  imports: [AgentIdentityAvatar, IconButton, IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    @let row = project();
    <div
      class="session-row"
      [class.session-row--menu-open]="menu.isOpen()"
      [attr.data-project-id]="row.id"
    >
      <span class="session-row__lead">
        @if (agent(); as agent) {
          <openclaw-agent-identity-avatar class="projects-row__icon" [agent]="agent" />
        } @else {
          <span class="projects-row__icon"><svg [appIcon]="icons.folder"></svg></span>
        }
      </span>
      <button
        type="button"
        class="session-row__main projects-row__main"
        [attr.aria-label]="row.displayName"
        [attr.aria-describedby]="factsId()"
        (click)="state.select(row.id)"
      >
        <span class="session-row__title">{{ row.displayName }}</span>
        <span class="session-row__facts" [id]="factsId()">
          @for (fact of facts(); track $index) {
            <span class="session-row__fact">{{ fact }}</span>
          }
          @if (row.repoRoot) {
            <span class="session-row__fact session-row__fact--mono">{{ path() }}</span>
          }
        </span>
      </button>
      <span class="session-row__end">
        @if (sharedWith(); as names) {
          <span
            class="session-row__fact projects-row__shared"
            [class.session-row__state]="hasMenu()"
          >
            <svg
              role="img"
              [attr.aria-label]="'projectsPage.sharedWith' | t"
              [appIcon]="icons.people"
            ></svg>
            {{ names }}
          </span>
        }
        @if (hasMenu()) {
          <span class="session-row__actions">
            <button
              appIconButton
              glyph="row"
              [id]="'project-menu-' + row.id + ':trigger'"
              [size]="28"
              [icon]="icons.more"
              [label]="('projectsPage.projectMenu' | t) + ': ' + row.displayName"
              [tooltip]="'projectsPage.projectMenu' | t"
              [disabled]="state.actionsDisabled()"
              [appMenuTrigger]="menu"
            ></button>
          </span>
        }
      </span>
      <app-menu
        #menu
        placement="bottom-end"
        [label]="('projectsPage.projectMenu' | t) + ': ' + row.displayName"
        [items]="items"
        (itemSelect)="choose($event.detail.id)"
      />
    </div>
  `,
  // From ui/src/styles/sessions.css.
  styles: `
    .projects-row__icon {
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--text) 10%, var(--bg));
      color: var(--muted);
      font-size: 17px;

      > svg {
        width: 16px;
        height: 16px;
      }
    }

    .projects-row__shared {
      gap: 5px;

      > svg {
        width: 13px;
        height: 13px;
      }
    }

    /* The path is worth more than the names, which the details show. */
    @media (max-width: 640px) {
      .session-row__end > .projects-row__shared {
        max-width: 28vw;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "session-row-item", role: "listitem" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectRow {
  readonly project = input.required<ProjectRecord>();

  protected readonly state = inject(ProjectsState);
  protected readonly icons = {
    folder: iconFor("folder"),
    more: iconFor("moreHorizontal"),
    people: iconFor("users"),
  };
  protected readonly factsId = computed(
    () => `project-facts-${encodeURIComponent(this.project().id)}`,
  );
  protected readonly hasMenu = computed(
    () => this.state.canAdmin() && this.project().source !== "workspace",
  );
  protected readonly agent = computed(() => this.state.agentOf(this.project()));
  protected readonly facts = computed(() => {
    const project = this.project();
    const cloned = project.source === "cloned" ? t("projectsPage.cloned") : undefined;
    return [project.repositoryIdentity, this.agent()?.name, cloned].filter(Boolean);
  });
  protected readonly path = computed(() => shortenHomePath(this.project().repoRoot ?? ""));
  /** The roles that can use the project. */
  protected readonly sharedWith = computed(() => {
    const access = this.state.accessOf(this.project());
    if (access === null) {
      return t("projectsPage.accessEveryone");
    }
    return (access ?? [])
      .filter((entry) => entry.enabled)
      .map((entry) => entry.role)
      .join(", ");
  });
  protected readonly items = computed((): readonly MenuItem[] => [
    { id: "rename", label: t("projectsPage.rename"), icon: iconFor("pencil") },
    { id: "remove", label: t("projectsPage.remove"), icon: iconFor("trash"), variant: "danger" },
  ]);

  protected choose(id: string): void {
    void (id === "rename" ? this.state.rename(this.project()) : this.state.remove(this.project()));
  }
}
