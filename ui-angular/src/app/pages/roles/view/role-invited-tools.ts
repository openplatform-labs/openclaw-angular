import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { DEFAULT_PARTICIPANT_TOOLS, participantTools } from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { Checkbox } from "../../../shared/ui/checkbox";
import { type RoleDraft, toggled } from "../state/role-draft";
import { RoleRawId } from "./role-raw-id";

const WARNINGS: Readonly<Record<string, string>> = {
  exec: "rolesPage.execWarning",
  github_publish: "rolesPage.publishWarning",
};

/** The tools on the turns of someone who was invited: the default ones, or exactly the ticked ones. */
@Component({
  selector: "app-role-invited-tools",
  imports: [
    CdsTag,
    Checkbox,
    IconDirective,
    RoleRawId,
    SettingsRow,
    SettingsSegmented,
    TranslatePipe,
  ],
  template: `
    <app-settings-row
      setting="role.sessions.invitedTools"
      stacked
      [label]="'rolesPage.tools' | t"
      [description]="'rolesPage.toolsDescription' | t: { count: tools().length.toString() }"
    >
      <div class="roles-tools">
        <app-settings-segmented
          [value]="custom() ? 'custom' : 'default'"
          [options]="modes()"
          [disabled]="!editable()"
          (valueChange)="setCustom($event === 'custom')"
        />
        <p class="roles-hint">
          {{ (custom() ? "rolesPage.toolsCustomHint" : "rolesPage.toolsDefaultHint") | t }}
          <app-role-raw-id>sessions.invitedTools</app-role-raw-id>
        </p>
        <div class="roles-tools__grid" role="group" [attr.aria-label]="'rolesPage.tools' | t">
          @for (tool of defaults; track tool) {
            <app-checkbox
              class="roles-tool"
              [checked]="tools().includes(tool)"
              [disabled]="!editable() || !custom()"
              (checkedChange)="setTool(tool, $event)"
            >
              <span class="roles-tool__text">
                <span
                  >{{ toolName(tool) }} <app-role-raw-id>{{ tool }}</app-role-raw-id></span
                >
                @if (warnings[tool] && tools().includes(tool)) {
                  <span class="roles-warning"
                    ><svg [appIcon]="icons.alertTriangle"></svg
                    ><span>{{ warnings[tool] | t }}</span></span
                  >
                }
              </span>
            </app-checkbox>
          }
          @for (tool of added(); track tool) {
            <app-checkbox
              class="roles-tool"
              [checked]="tools().includes(tool)"
              [disabled]="!editable()"
              (checkedChange)="setAddedTool(tool, $event)"
            >
              <span class="roles-tool__text">
                <span
                  ><app-role-raw-id>{{ tool }}</app-role-raw-id>
                  <cds-tag size="sm" type="gray">{{ "rolesPage.toolAdded" | t }}</cds-tag></span
                >
              </span>
            </app-checkbox>
          }
        </div>
        <p class="roles-hint roles-hint--locked">
          <svg [appIcon]="icons.lock"></svg>
          <span>{{ "rolesPage.toolsLockedHint" | t }}</span>
        </p>
      </div>
    </app-settings-row>
  `,
  styleUrls: ["../styles/role-notes.css", "../styles/role-checks.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleInvitedTools {
  readonly draft = input.required<RoleDraft>();
  readonly editable = input.required<boolean>();
  readonly savedTools = input.required<readonly string[]>();

  protected readonly icons = iconData;
  protected readonly defaults = DEFAULT_PARTICIPANT_TOOLS;
  protected readonly warnings = WARNINGS;
  private readonly role = computed(() => this.draft().view());
  protected readonly tools = computed(() => participantTools(this.role()));
  protected readonly custom = computed(() => this.role().sessions.invitedTools !== undefined);
  protected readonly added = computed(() =>
    [...new Set([...this.savedTools(), ...this.tools()])].filter(
      (tool) => !DEFAULT_PARTICIPANT_TOOLS.includes(tool),
    ),
  );
  protected readonly modes = computed(() => [
    { value: "default" as const, label: t("rolesPage.toolsDefault") },
    { value: "custom" as const, label: t("rolesPage.toolsCustom") },
  ]);

  /** Empty for a tool that ui/src has not named yet: its id stands beside it. */
  protected toolName(tool: string): string {
    const key = "rolesTools." + tool;
    const name = t(key);
    return name === key ? "" : name;
  }

  protected setCustom(custom: boolean): void {
    this.draft().edit((role) => {
      if (custom) {
        role.sessions.invitedTools = [...participantTools(role)];
        delete role.sessions.invitedAlsoAllow;
      } else {
        delete role.sessions.invitedTools;
      }
    });
  }

  protected setTool(tool: string, on: boolean): void {
    this.draft().edit(({ sessions }) => {
      sessions.invitedTools = toggled(sessions.invitedTools ?? [], tool, on);
    });
  }

  /** A tool that is no default one is an exception of the default tools, or one of the own list. */
  protected setAddedTool(tool: string, on: boolean): void {
    this.draft().edit(({ sessions }) => {
      if (sessions.invitedTools) {
        sessions.invitedTools = toggled(sessions.invitedTools, tool, on);
        return;
      }
      const next = toggled(sessions.invitedAlsoAllow ?? [], tool, on);
      if (next.length) {
        sessions.invitedAlsoAllow = next;
      } else {
        delete sessions.invitedAlsoAllow;
      }
    });
  }
}
