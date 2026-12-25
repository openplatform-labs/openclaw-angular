import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import type { PeopleOperationError } from "@ui/pages/access/people-error.ts";
import { formatDay, roleName } from "@ui/pages/access/people-format.ts";
import type { Invite } from "@ui/pages/access/types.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { AccessAvatar } from "./access-avatar";
import { OperationErrorView } from "./operation-error";
import { MotionEnterDirective, MotionGroupDirective, PeopleMotion } from "./people-motion";

/** The people who opened an invitation link and wait for the owner. */
@Component({
  selector: "app-access-pending-requests",
  imports: [
    AccessAvatar,
    CdsButton,
    MotionEnterDirective,
    MotionGroupDirective,
    OperationErrorView,
  ],
  templateUrl: "./pending-requests.html",
  styleUrls: ["../styles/rows.css", "../styles/details.css", "../styles/requests.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingRequests {
  readonly invites = input.required<readonly Invite[]>();
  readonly fingerprints = input.required<ReadonlyMap<string, string>>();
  readonly error = input<PeopleOperationError | null>(null);
  /** One request that a link asks to review. */
  readonly reviewing = input(false, { transform: flag });
  readonly readOnly = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly decide = output<{ invite: Invite; approve: boolean }>();
  readonly refresh = output();

  private readonly motion = inject(PeopleMotion);

  protected readonly failed = computed(() => this.error()?.target.startsWith("request:") ?? false);
  /** The error of a request that is not listed any more. */
  protected readonly departedError = computed(() => {
    const error = this.error();
    return error &&
      this.failed() &&
      !this.invites().some((invite) => error.target === `request:${invite.inviteId}`)
      ? error
      : null;
  });
  protected readonly rows = computed(() => {
    getLocale();
    const error = this.error();
    return this.invites().flatMap((invite) => {
      const { pending, existingProfile } = invite;
      if (!pending) return [];
      const { email, displayName, locationHint } = pending.reported;
      const reviewing = this.reviewing();
      return {
        invite,
        email,
        title: reviewing ? displayName || email || invite.label : email || "OpenClaw ID account",
        showEmail: reviewing && Boolean(displayName && email),
        facts: `${roleName(invite.role)} invite · ${locationHint ?? "location unknown"} · decide by ${formatDay(pending.decideBy)}`,
        joinsAs: existingProfile && (existingProfile.displayName || existingProfile.id),
        deviceId: this.fingerprints().get(pending.devicePub) ?? "unavailable",
        error: error?.target === `request:${invite.inviteId}` ? error : null,
      };
    });
  });

  protected toggleDetails(): void {
    requestAnimationFrame(this.motion.prepare());
  }
}
