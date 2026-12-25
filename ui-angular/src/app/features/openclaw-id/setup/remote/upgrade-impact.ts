import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import type { RemoteUpgrade } from "./remote-setup-types";

/** What has to be connected again after the upgrade. A number that nobody can tell is unknown. */
@Component({
  selector: "app-upgrade-impact",
  imports: [TranslatePipe],
  template: `
    @if (rows().length) {
      <dl>
        @for (row of rows(); track row.label) {
          <div>
            <dt>{{ row.label | t }}</dt>
            <dd>{{ row.count ?? ("openclawId.resetUnknown" | t) }}</dd>
          </div>
        }
      </dl>
    }
  `,
  // `.id-reset__counts` in ui/src/components/openclaw-id/reset-dialog.css.
  styles: `
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
      gap: 6px 24px;
      margin: 0;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);

      > div {
        display: flex;
        gap: 8px;
        align-items: center;
      }
    }

    dt {
      color: var(--muted);
    }

    dd {
      margin: 0;
      margin-inline-start: auto;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
  `,
  host: { "[style.display]": "rows().length ? 'block' : 'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpgradeImpact {
  readonly impact = input.required<RemoteUpgrade["impact"]>();

  protected readonly rows = computed(() => {
    const impact = this.impact();
    return [
      { label: "openclawId.resetOwnerDevices", count: impact.ownerDevices },
      { label: "openclawId.resetMembers", count: impact.members },
      { label: "openclawId.resetNodes", count: impact.nodes },
      { label: "openclawId.resetInvites", count: impact.pendingInvites },
      { label: "openclawId.remotePaused", count: impact.automations },
    ].filter(({ count }) => count !== 0);
  });
}
