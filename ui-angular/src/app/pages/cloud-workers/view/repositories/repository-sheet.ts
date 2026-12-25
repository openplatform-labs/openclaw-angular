import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { Button } from "../../../../shared/ui/button";
import type { CloudEnvironmentSheet } from "../../state/cloud-environment-rows";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";
import { BuildRow } from "../snapshots/build-row";
import { SnapshotMenu } from "../snapshots/snapshot-menu";
import { SnapshotRow } from "../snapshots/snapshot-row";
import { RepositoryMachine } from "./repository-machine";
import { RepositorySetup } from "./repository-setup";

/** One repository: snapshots, builds, setup and cloud device. Content goes below the header. */
@Component({
  selector: "app-cloud-repository-sheet",
  imports: [
    BuildRow,
    Button,
    RepositoryMachine,
    RepositorySetup,
    SettingsSection,
    SnapshotMenu,
    SnapshotRow,
    TranslatePipe,
  ],
  template: `
    @let shown = sheet();
    @let rebuild = state.rebuild();
    <section class="cloud-environments__sheet" [attr.aria-label]="shown.label">
      <header>
        <h2>{{ shown.label }}</h2>
        <div class="actions">
          <span [title]="rebuild.reason ?? ''">
            <button
              appButton
              kind="tertiary"
              type="button"
              [disabled]="rebuild.disabled"
              [attr.aria-disabled]="rebuild.waiting ? 'true' : null"
              (click)="state.rebuildCurrent()"
            >
              {{ "cloudWorkersPage.snapshots.rebuild" | t }}
            </button>
            @if (rebuild.reason; as reason) {
              <span class="sr-only">{{ reason }}</span>
            }
          </span>
          @if (only(); as image) {
            <app-cloud-snapshot-menu [image]="image" />
          }
        </div>
      </header>
      <ng-content />
      @if (state.snapshotsKnown() || shown.builds.length > 0) {
        <app-settings-section [heading]="'cloudWorkersPage.environments.snapshot' | t">
          @for (image of shown.images; track image.profileKey) {
            <app-cloud-snapshot-row [image]="image" [named]="!only()" [actions]="!only()" />
          } @empty {
            @if (state.snapshotsKnown()) {
              <p>{{ "cloudWorkersPage.environments.coldOnly" | t }}</p>
            }
          }
          @for (build of shown.builds; track build.environment.id) {
            <app-cloud-build-row [build]="build" />
          }
        </app-settings-section>
      }
      <app-cloud-repository-setup [sheet]="shown" />
      <app-cloud-repository-machine [sheet]="shown" />
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 20px;
      overflow-wrap: anywhere;
    }

    header {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
    }

    h2 {
      min-width: 0;
      margin: 0;
      color: var(--text-strong);
      font-size: 18px;
      font-weight: 600;
      line-height: 1.35;
    }

    .actions {
      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;
    }

    p {
      margin: 0;
      padding: 14px 16px;
      color: var(--muted);
      font-size: 13px;
    }

    @media (max-width: 560px) {
      header {
        flex-wrap: wrap;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositorySheet {
  readonly sheet = input.required<CloudEnvironmentSheet>();

  protected readonly state = inject(CloudEnvironmentsState);
  /** A single snapshot has its menu in the header. */
  protected readonly only = computed(() => {
    const { images } = this.sheet();
    return images.length === 1 ? images[0] : undefined;
  });
}
