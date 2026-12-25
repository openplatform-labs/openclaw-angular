import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { CreatedInvite } from "@ui/pages/access/invites.ts";
import { formatDay, roleName } from "@ui/pages/access/people-format.ts";
import { Button } from "../../../shared/ui/button";
import { AccessAvatar } from "./access-avatar";

/** The new invitation link. It is shown here only, and gone with this card. */
@Component({
  selector: "app-access-created-invite",
  imports: [AccessAvatar, Button],
  template: `
    <app-access-avatar [name]="invite().email" />
    <div class="ocid-access__person" role="status">
      <div class="ocid-access__title">{{ invite().email }}</div>
      <p class="ocid-access__hint">
        {{ roleName(invite().role) }} invite · expires {{ formatDay(invite().expiresAt) }}
      </p>
    </div>
    <button #next appButton type="button" kind="ghost" (click)="again.emit()">
      Invite someone
    </button>
    <div class="ocid-access__link">
      <div class="ocid-access__link-copy">
        <code class="ocid-access__url" [attr.title]="invite().url">{{ invite().url }}</code>
        <button
          appButton
          type="button"
          [attr.aria-label]="copied() ? 'Copied' : 'Copy link'"
          (click)="copy()"
        >
          <span role="status">{{ copied() ? "Copied" : "Copy link" }}</span>
        </button>
      </div>
      <p class="ocid-access__hint">
        Send this link privately. Anyone with it can request access, but only you can approve them.
      </p>
    </div>
  `,
  styleUrl: "../styles/created-invite.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__created" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreatedInviteCard {
  readonly invite = input.required<CreatedInvite & { role: string }>();
  readonly again = output();

  private readonly next = viewChild.required("next", {
    read: ElementRef<HTMLButtonElement>,
  });
  protected readonly copied = signal(false);
  protected readonly formatDay = formatDay;
  protected readonly roleName = roleName;

  focus(): void {
    this.next().nativeElement.focus();
  }

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.invite().url);
      this.copied.set(true);
    } catch {
      this.copied.set(false);
    }
  }
}
