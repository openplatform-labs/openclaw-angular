import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { roleText } from "@ui/pages/access/access-text.ts";
import { roleName } from "@ui/pages/access/people-format.ts";
import { unreadySandboxRoles } from "@ui/pages/access/people-roles.ts";
import type { Role } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { Button } from "../../../shared/ui/button";
import type { SandboxSetup } from "./people.state";

function reason(role: Role): string {
  const readiness = role.defined ? role.sandbox : undefined;
  if (readiness?.ready !== false) return "";
  return readiness.reason === "engine_unavailable"
    ? roleText("sandboxEngineUnavailable", {
        engine: readiness.backend === "podman" ? "Podman" : "Docker",
      })
    : roleText("sandboxImageMissing");
}

/** Roles that nobody can get before their sandbox works, and an agent to set that up. */
@Component({
  selector: "app-access-sandbox-notice",
  imports: [Button, CdsButton, TranslatePipe],
  template: `
    @if (unready().length) {
      <div class="ocid-access__role-notice ocid-access__notice-box" role="status">
        <div class="ocid-access__notice-text">
          @for (role of unready(); track role.name) {
            <p>
              <strong>{{ role.title }}</strong> {{ role.reason }}
            </p>
          }
          @if (setup()) {
            <p class="ocid-access__hint">
              {{
                (status() === "asked" ? "accessPage.sandboxAsked" : "accessPage.sandboxAskBody") | t
              }}
            </p>
            @if (status() === "failed") {
              <p class="ocid-access__hint">{{ "accessPage.sandboxAskFailed" | t }}</p>
            }
          }
        </div>
        @if (setup(); as setup) {
          @if (status() === "asked") {
            <cds-button size="sm" kind="tertiary" (click)="setup.checkAgain()">{{
              "accessPage.sandboxCheckAgain" | t
            }}</cds-button>
          } @else {
            <button
              appButton
              type="button"
              [busy]="status() === 'asking'"
              (click)="setup.ask(unreadyRoles())"
            >
              {{ "accessPage.sandboxAsk" | t }}
            </button>
          }
        }
      </div>
    }
  `,
  styleUrl: "../styles/role-notices.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SandboxRoleNotice {
  readonly roles = input.required<readonly Role[]>();
  readonly setup = input<SandboxSetup>();

  protected readonly unreadyRoles = computed(() => unreadySandboxRoles([...this.roles()]));
  protected readonly unready = computed(() =>
    this.unreadyRoles().map((role) => ({
      name: role.name,
      title: roleText("sandboxNeeded", { role: roleName(role.name) }),
      reason: reason(role),
    })),
  );
  protected readonly status = computed(() => this.setup()?.status() ?? "idle");
}
