import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { SnapshotImage } from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import { createVisibleTime } from "../../../../core/adapters/visible-clock";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { flag } from "../../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";
import { SnapshotMenu } from "./snapshot-menu";
import { snapshotFacts, snapshotName } from "./snapshot-text";

/** One snapshot: its state and age, and what it needs from the operator. */
@Component({
  selector: "app-cloud-snapshot-row",
  imports: [CdsButton, InlineAlert, SnapshotMenu, TranslatePipe],
  template: `
    @let shown = facts();
    <div class="summary">
      <div class="facts">
        @if (named()) {
          <strong>{{ name() }}</strong>
        }
        <span>{{ shown.state }}</span>
        @if (shown.commit) {
          <code>{{ shown.commit }}</code>
        }
        @if (shown.built) {
          <span>{{ shown.built }}</span>
        }
        @if (shown.lastUsed) {
          <span>{{ shown.lastUsed }}</span>
        }
      </div>
      @if (actions()) {
        <app-cloud-snapshot-menu [image]="image()" />
      }
    </div>
    @if (image().captureUnsupported; as unsupported) {
      <p>{{ unsupported.message }}</p>
    }
    @if (image().retirement; as retirement) {
      <app-inline-alert tone="warning" role="status">{{
        "cloudWorkersPage.snapshots.retirementHint" | t: { checkpoint: retirement.checkpointId }
      }}</app-inline-alert>
    }
    @if (image().capture?.phase === "uncertain") {
      <div class="recovery">
        <span>{{ "cloudWorkersPage.snapshots.uncertain" | t }}</span>
        <cds-button
          size="sm"
          kind="tertiary"
          [disabled]="!state.canRecover(image())"
          (click)="recover()"
          >{{ "cloudWorkersPage.snapshots.recover" | t }}</cds-button
        >
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      padding: 14px 16px;
      overflow-wrap: anywhere;
    }

    :host + :host {
      border-top: 1px solid var(--border);
    }

    .summary,
    .recovery {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      justify-content: space-between;
      min-width: 0;
    }

    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 16px;
      min-width: 0;
      color: var(--muted);
      font-size: 13px;
    }

    strong {
      color: var(--text-strong);
      font-weight: 600;
    }

    p {
      margin: 0;
      color: var(--muted);
      font-size: 13px;
    }
  `,
  host: { class: "cloud-environments__snapshot", role: "group", "[attr.aria-label]": "name()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SnapshotRow {
  readonly image = input.required<SnapshotImage>();
  /** Writes the name of its profile before the facts. */
  readonly named = input(false, { transform: flag });
  /** Shows the menu here, not in a header. */
  readonly actions = input(false, { transform: flag });

  protected readonly state = inject(CloudEnvironmentsState);
  private readonly minute = createVisibleTime(60_000);
  protected readonly name = computed(() => snapshotName(this.image()));
  protected readonly facts = computed(() => {
    this.minute();
    return snapshotFacts(this.image());
  });

  protected recover(): void {
    if (this.state.canRecover(this.image())) {
      void this.state.recoverCapture(this.image());
    }
  }
}
