import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  acceptsInvitations,
  type InvitedAccess,
  type InvitedPermission,
} from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import type { RoleDraft } from "../state/role-draft";
import { PERMISSION_KEYS } from "./role-facts";
import { RoleInvitedTools } from "./role-invited-tools";
import { RoleRawId } from "./role-raw-id";

const ACCESS: readonly InvitedAccess[] = ["read", "suggest", "send"];
const PERMISSIONS: readonly InvitedPermission[] = ["read-only", "guarded", "workspace", "full"];

/** How much an invitation to a session can give, and what applies on the turns of the invited. */
@Component({
  selector: "app-role-invited-section",
  imports: [
    RoleInvitedTools,
    RoleRawId,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    SettingsSelect,
    SettingsToggleRow,
    TranslatePipe,
  ],
  templateUrl: "./role-invited-section.html",
  styleUrl: "../styles/role-notes.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleInvitedSection {
  readonly draft = input.required<RoleDraft>();
  readonly editable = input.required<boolean>();
  /** The tools of the saved role, which stay in the list after they were unticked. */
  readonly savedTools = input.required<readonly string[]>();

  protected readonly sessions = computed(() => this.draft().view().sessions);
  protected readonly invitable = computed(() => acceptsInvitations(this.sessions().others));
  protected readonly access = computed(() => this.sessions().maxInvitedAccess);
  protected readonly permission = computed(() => this.sessions().invitedPermission ?? "workspace");
  protected readonly permissionKey = computed(() => PERMISSION_KEYS[this.permission()]);
  protected readonly accessOptions = computed(() =>
    ACCESS.map((value) => ({
      value,
      label: t("rolesOptions.access." + value + ".label"),
      title: t("rolesOptions.access." + value + ".description"),
    })),
  );
  protected readonly permissionOptions = computed(() =>
    PERMISSIONS.map((value) => ({
      value,
      label: t("rolesOptions.permission." + PERMISSION_KEYS[value] + ".label"),
    })),
  );

  protected setInvitable(on: boolean): void {
    this.draft().edit(({ sessions }) => {
      if (on) {
        sessions.maxInvitedAccess = "read";
      } else {
        delete sessions.maxInvitedAccess;
      }
    });
  }

  protected setAccess(value: InvitedAccess): void {
    this.draft().edit(({ sessions }) => {
      sessions.maxInvitedAccess = value;
    });
  }

  protected setPermission(value: InvitedPermission): void {
    this.draft().edit(({ sessions }) => {
      if (value === "workspace") {
        delete sessions.invitedPermission;
      } else {
        sessions.invitedPermission = value;
      }
    });
  }
}
