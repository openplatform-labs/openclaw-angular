import { ChangeDetectionStrategy, Component, computed, input, model } from "@angular/core";
import type { ResetImpact } from "@openclaw-src/shared/openclaw-id-reset.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Checkbox } from "../../../../shared/ui/checkbox";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

/** What a reset removes, and the consent to it. A number that the Gateway cannot tell is unknown. */
@Component({
  selector: "app-reset-impact",
  imports: [Checkbox, TranslatePipe],
  template: `
    <strong class="host">{{ impact().hostname ?? ("openclawId.resetUnknown" | t) }}</strong>
    <p>{{ "openclawId.resetImpact" | t }}</p>
    <dl>
      @for (row of rows(); track row.label) {
        <div>
          <dt>{{ row.label | t }}</dt>
          <dd>{{ row.count ?? ("openclawId.resetUnknown" | t) }}</dd>
        </div>
      }
    </dl>
    <p>{{ "openclawId.resetWork" | t }}</p>
    <app-checkbox [label]="'openclawId.resetConfirm' | t" [(checked)]="consented" />
  `,
  // The rows are those of ui/src/components/openclaw-id/reset-dialog.css.
  styles: `
    :host {
      display: grid;
      gap: 12px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    p,
    dl,
    dd {
      margin: 0;
    }

    .host {
      color: var(--text-strong);
    }

    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr));
      gap: 6px 24px;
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
      margin-inline-start: auto;
      font-variant-numeric: tabular-nums;
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetImpactView {
  readonly impact = input.required<ResetImpact>();
  readonly consented = model(false);

  protected readonly rows = computed(() => {
    const impact = this.impact();
    return [
      { label: "openclawId.resetMembers", count: impact.members },
      { label: "openclawId.resetNodes", count: impact.nodes },
      { label: "openclawId.resetOwnerDevices", count: impact.ownerDevices },
      { label: "openclawId.resetMemberDevices", count: impact.memberDevices },
      { label: "openclawId.resetInvites", count: impact.openInvites },
      { label: "openclawId.resetApprovals", count: impact.pendingApprovals },
      { label: "openclawId.resetSuspended", count: impact.scheduledWork?.suspended },
      { label: "openclawId.resetRetained", count: impact.scheduledWork?.retained },
    ];
  });
}
