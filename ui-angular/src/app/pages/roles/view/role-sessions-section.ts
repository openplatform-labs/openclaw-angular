import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { projectAgents } from "@ui/lib/reactive/domain-capabilities.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SessionsOthers } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Checkbox } from "../../../shared/ui/checkbox";
import { type RoleDraft, toggled } from "../state/role-draft";
import { RoleRawId } from "./role-raw-id";

const OTHERS: readonly SessionsOthers[] = ["none", "invited", "view", "suggest", "write"];

/** What the role may do with sessions: those of others, the own ones, and with which agents. */
@Component({
  selector: "app-role-sessions-section",
  imports: [
    Checkbox,
    RoleRawId,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'rolesPage.sessionsHeading' | t">
      <app-settings-row
        setting="role.sessions.others"
        stacked="narrow"
        [label]="'rolesPage.others' | t"
      >
        <ng-container data-row-description
          >{{ "rolesOptions.others." + role().sessions.others + ".description" | t }}
          <app-role-raw-id>sessions.others</app-role-raw-id></ng-container
        >
        <app-settings-select
          [value]="role().sessions.others"
          [options]="others()"
          [disabled]="!editable()"
          (valueChange)="setOthers($event)"
        />
      </app-settings-row>
      <app-settings-toggle-row
        setting="role.sandbox"
        [label]="'rolesPage.sandbox' | t"
        [checked]="role().sandbox === 'required'"
        [disabled]="!editable()"
        (checkedChange)="setSandbox($event)"
      >
        <ng-container data-row-description
          >{{
            (role().sandbox === "required"
              ? "rolesPage.sandboxRequired"
              : "rolesPage.sandboxInherit"
            ) | t
          }}
          <app-role-raw-id>sandbox</app-role-raw-id></ng-container
        >
      </app-settings-toggle-row>
      <app-settings-row setting="role.agents" stacked [label]="'rolesPage.agents' | t">
        <ng-container data-row-description
          >{{ "rolesPage.agentsDescription" | t }}
          <app-role-raw-id>agents</app-role-raw-id></ng-container
        >
        <div
          class="roles-checks"
          role="group"
          aria-labelledby="role.agents-title"
          [class.roles-checks--invalid]="unusable()"
        >
          <app-checkbox
            class="roles-check"
            [label]="'rolesPage.allAgents' | t"
            [checked]="role().agents === '*'"
            [disabled]="!editable()"
            (checkedChange)="setAllAgents($event)"
          />
          @for (agent of agents(); track $index) {
            <app-checkbox
              class="roles-check"
              [label]="agentName()(agent.id)"
              [checked]="chosen()?.has(agent.id) ?? true"
              [disabled]="!editable() || role().agents === '*'"
              (checkedChange)="setAgent(agent.id, $event)"
            />
          }
          @if (unusable()) {
            <span class="roles-error" role="alert">{{ "rolesPage.issueNoAgents" | t }}</span>
          }
        </div>
      </app-settings-row>
    </app-settings-section>
  `,
  styleUrls: ["../styles/role-notes.css", "../styles/role-checks.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleSessionsSection {
  readonly draft = input.required<RoleDraft>();
  readonly editable = input.required<boolean>();
  readonly agentName = input.required<(id: string) => string>();

  private readonly roster = projectAgents(inject(APPLICATION_CONTEXT).agents);
  protected readonly role = computed(() => this.draft().view());
  protected readonly agents = computed(() => this.roster.read().agentsList?.agents ?? []);
  /** Null while every agent is allowed. */
  protected readonly chosen = computed(() => {
    const { agents } = this.role();
    return agents === "*" ? null : new Set(agents);
  });
  protected readonly unusable = computed(() => this.draft().issues().includes("noAgents"));
  protected readonly others = computed(() =>
    OTHERS.map((value) => ({ value, label: t("rolesOptions.others." + value + ".label") })),
  );

  protected setOthers(value: SessionsOthers): void {
    this.draft().edit((role) => {
      role.sessions.others = value;
      if (value === "invited") role.sessions.maxInvitedAccess ??= "read";
    });
  }

  protected setSandbox(required: boolean): void {
    this.draft().edit((role) => {
      if (required) {
        role.sandbox = "required";
      } else {
        delete role.sandbox;
      }
    });
  }

  /** Without "all", the role starts with the agents that exist now. */
  protected setAllAgents(all: boolean): void {
    this.draft().edit((role) => {
      role.agents = all ? "*" : this.agents().map((agent) => agent.id);
    });
  }

  protected setAgent(id: string, on: boolean): void {
    this.draft().edit((role) => {
      role.agents = toggled(role.agents === "*" ? [] : role.agents, id, on);
    });
  }
}
