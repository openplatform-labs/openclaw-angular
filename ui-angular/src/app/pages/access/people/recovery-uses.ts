import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import type { Member, MemberRecoveryUse } from "@ui/pages/access/types.ts";
import { AccessAvatar } from "./access-avatar";

/** Every use of a recovery kit, also of members and browsers that are gone. */
@Component({
  selector: "app-access-recovery-uses",
  imports: [AccessAvatar],
  template: `
    @if (rows().length) {
      <section class="ocid-access__section" aria-labelledby="ocid-access-recovery-uses">
        <h3 id="ocid-access-recovery-uses">Recovery kit history</h3>
        <p class="ocid-access__hint">
          Browsers added with a member's recovery kit. These records stay after a kit is replaced or
          a member or browser is removed. Dismissing the alert in Notifications does not remove its
          record.
        </p>
        <ul class="ocid-access__list">
          @for (row of rows(); track row.seq) {
            <li class="ocid-access__row">
              <app-access-avatar [name]="row.name" />
              <div class="ocid-access__person ocid-access__recovery-use">
                <div class="ocid-access__title">
                  {{ row.name }}{{ row.removed ? " (removed)" : "" }} used a recovery kit
                </div>
                <p class="ocid-access__hint">Browser added: {{ row.device }}</p>
                <time class="ocid-access__hint" [attr.datetime]="row.iso">{{ row.time }}</time>
                @if (row.href) {
                  <a data-app-route [href]="row.href">Review browser</a>
                }
              </div>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: "../styles/rows.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecoveryUses {
  readonly uses = input.required<readonly MemberRecoveryUse[]>();
  readonly members = input.required<readonly Member[]>();
  readonly pageHref = input.required<(params?: AccessParams) => string>();

  protected readonly rows = computed(() => {
    const format = new Intl.DateTimeFormat(getLocale(), {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      timeZoneName: "short",
    });
    return this.uses()
      .toSorted((a, b) => b.seq - a.seq)
      .map((use) => {
        const member = this.members().find((row) => row.accountId === use.accountId);
        const time = new Date(use.usedAt * 1000);
        return {
          seq: use.seq,
          name: use.memberName,
          device: use.deviceLabel,
          removed: !member,
          iso: time.toISOString(),
          time: format.format(time),
          href: member?.peerKeys.includes(use.peerKey)
            ? this.pageHref()({ member: use.accountId, device: use.peerKey })
            : null,
        };
      });
  });
}
