import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  buildRoleEdit,
  personalRole,
  personalRoleName,
  withParticipantTools,
  type RoleDefinition,
} from "@ui/pages/roles/role-catalog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { profileLabel } from "../view/role-person";
import { type ClearTools, RoleCreatingDialog } from "./role-dialog";
import { RoleDialogFrame } from "./role-dialog-frame";
import { RoleNameField, roleNameProblem } from "./role-name-field";
import { RolePeoplePicker } from "./role-people-picker";

/**
 * Turns tools that someone was allowed in one session into tools of their role. A role that only this
 * person has is changed. Otherwise they get a copy of their role, because the others keep theirs.
 */
@Component({
  selector: "app-make-permanent-dialog",
  imports: [
    InlineAlert,
    RetryAction,
    RoleDialogFrame,
    RoleNameField,
    RolePeoplePicker,
    TranslatePipe,
  ],
  templateUrl: "./make-permanent-dialog.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MakePermanentDialog extends RoleCreatingDialog {
  readonly person = input.required<string>();
  readonly tools = input.required<readonly string[]>();
  /** Takes the allowances of the session back. `false` when that failed. */
  readonly clear = input.required<ClearTools>();

  private readonly updated = signal<string | null>(null);
  protected readonly clearing = signal(false);
  protected readonly clearFailed = signal(false);

  protected readonly peopleError = computed(() =>
    this.roles().peopleLoaded() ? null : this.roles().peopleError(),
  );
  protected readonly loading = computed(
    () => this.roles().loading() || (!this.roles().peopleLoaded() && !this.peopleError()),
  );
  protected readonly profile = computed(() =>
    this.roles()
      .profiles()
      .find((entry) => entry.id === this.person()),
  );
  protected readonly source = computed(() => this.profile()?.effectiveRole ?? "");
  private readonly definition = computed(
    () =>
      this.roles()
        .catalog()
        .roles.find((role) => role.name === this.source())?.definition,
  );
  protected readonly label = computed(() => {
    const profile = this.profile();
    return profile ? profileLabel(profile) : this.person();
  });
  protected readonly name = linkedSignal(() =>
    this.source() ? personalRoleName(this.source(), this.label()) : "",
  );
  protected readonly problem = computed(() =>
    this.created() ? null : roleNameProblem(this.name(), this.taken),
  );
  /** The role of this person alone, which takes the tools itself. */
  protected readonly target = computed(
    () =>
      this.updated() ??
      (this.created() || this.loading()
        ? null
        : personalRole(this.roles().catalog(), this.roles().profiles(), this.person())),
  );
  protected readonly saved = computed(() =>
    Boolean(this.updated() || (this.created() && !this.unassigned())),
  );
  protected readonly reason = computed(() => {
    const roles = this.roles();
    if (!roles.canAdmin()) return t("rolesPage.adminOnly");
    const loadError = roles.loadError();
    if (loadError) return t("rolesPage.loadFailed") + " " + loadError;
    if (this.loading() || this.saved() || this.peopleError()) return null;
    if (!this.profile()) return t("rolesPage.permanentUnknownPerson");
    return this.definition() ? null : t("rolesPage.permanentNoRole", { name: this.label() });
  });
  protected readonly blocked = computed(
    () =>
      Boolean(this.reason()) ||
      this.loading() ||
      (!this.saved() &&
        (Boolean(this.peopleError()) ||
          !this.definition() ||
          (!this.target() && (!this.name() || this.problem() !== null)))),
  );
  protected readonly description = computed(() => {
    const names = { role: this.source(), name: this.label() };
    if (this.target()) return t("rolesPage.permanentDescriptionInPlace", names);
    return this.source()
      ? t("rolesPage.permanentDescription", names)
      : t("rolesPage.permanentDescriptionNoRole", names);
  });
  protected readonly submitLabel = computed(() => {
    if (this.clearFailed()) return t("rolesPage.permanentRetryClear");
    if (this.unassigned()) return t("rolesPage.retryAssign");
    const name = this.label();
    return this.target()
      ? t("rolesPage.permanentAddSubmit", { tools: this.tools().join(", "), name })
      : t("rolesPage.permanentSubmit", { name });
  });
  protected readonly people = computed(() => {
    const profile = this.profile();
    return profile ? [profile] : [];
  });
  protected readonly always = () => true;
  protected readonly change = () => this.source() + " → " + (this.created() ?? this.name());

  protected submit(): void {
    const definition = this.definition();
    const role = this.target();
    if (role) {
      void this.addTools(role, definition);
    } else {
      void this.createRole(
        this.name(),
        definition && withParticipantTools(definition, this.tools()),
        this.people(),
        () => this.clearSession(),
      );
    }
  }

  private async addTools(role: string, base: RoleDefinition | undefined): Promise<void> {
    const tools = this.tools();
    if (!this.updated()) {
      const saved =
        base !== undefined &&
        (await this.roles().patch(
          (config) => buildRoleEdit(config, role, base, withParticipantTools(base, tools)),
          "Add session tools to role " + role,
          t("rolesPage.saved"),
        ));
      if (!saved) return;
      this.updated.set(role);
    }
    if (await this.clearSession()) {
      this.closeDialog()();
      this.openRole()(role);
    }
  }

  private async clearSession(): Promise<boolean> {
    this.clearing.set(true);
    try {
      const cleared = await this.clear()(this.tools());
      this.clearFailed.set(!cleared);
      return cleared;
    } catch {
      this.clearFailed.set(true);
      return false;
    } finally {
      this.clearing.set(false);
    }
  }
}
