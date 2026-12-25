import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { registerRolesEnglish } from "@ui/i18n/locales/en-roles.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { RetryAction } from "../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsEmpty, SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import type { RoleDialogRequest } from "./dialogs/role-dialog";
import { RoleDialogs } from "./dialogs/role-dialogs";
import { createRoles } from "./state/roles.state";
import { RoleEditor } from "./view/role-editor";
import { RoleList } from "./view/role-list";

registerEnglishCatalog(registerRolesEnglish);

/** Who may do what: the roles, the people who have them, and one role with `?role=<name>`. */
@Component({
  selector: "app-roles-page",
  imports: [
    InlineAlert,
    RetryAction,
    RoleDialogs,
    RoleEditor,
    RoleList,
    SettingsEmpty,
    SettingsPage,
    SettingsPageHeader,
    SettingsSkeleton,
    SettingsWorkspace,
    TranslatePipe,
  ],
  templateUrl: "./roles.page.html",
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolesPage {
  readonly routeId = input.required<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly route = inject(ROUTE_PAGE);
  protected readonly roles = createRoles();
  protected readonly dialog = signal<RoleDialogRequest | null>(null);
  protected readonly selected = computed(
    () => new URLSearchParams(this.route.location().search).get("role") ?? "",
  );
  protected readonly definition = computed(() => {
    const name = this.selected();
    return name
      ? this.roles.catalog().roles.find((role) => role.name === name)?.definition
      : undefined;
  });

  constructor() {
    const status = signal<RoutePageStatus>({ kind: "pending" });
    const load = () =>
      this.context.runtimeConfig.ensureLoaded().then(
        () => status.set({ kind: "ready" }),
        (error: unknown) => status.set({ kind: "error", error }),
      );
    this.route.connect({
      status: status.asReadonly(),
      reload: () => (status().kind === "error" ? load() : this.roles.reload()),
    });
    void load();
  }

  protected readonly open = (name: string): void => {
    this.roles.clearMessages();
    this.context.navigate("roles", {
      search: name ? "?" + new URLSearchParams({ role: name }).toString() : "",
    });
  };

  protected readonly closeDialog = (): void => {
    this.roles.clearMessages();
    this.dialog.set(null);
  };
}
