import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import type { CloudEnvironmentSheet } from "../../state/cloud-environment-rows";
import { snapshotName } from "../snapshots/snapshot-text";

/** How a repository is prepared, how long each step took, and what went wrong. */
@Component({
  selector: "app-cloud-repository-setup",
  imports: [InlineAlert, SettingsSection, TranslatePipe],
  template: `
    @let setup = sheet().setup;
    <app-settings-section [heading]="'cloudWorkersPage.environments.setup' | t">
      <div class="cloud-environments__source" [title]="notes()">
        @switch (setup.source) {
          @case ("script") {
            <code>.openclaw/worktree-setup.sh</code>
          }
          @case ("devcontainer") {
            {{ "cloudWorkersPage.environments.devcontainer" | t }}
          }
          @case ("detected") {
            {{ "cloudWorkersPage.environments.detected" | t }}
          }
          @default {
            —
          }
        }
        @if (notes(); as text) {
          <span class="sr-only">{{ text }}</span>
        }
      </div>
      @if (setup.phases.length > 0) {
        <ol class="cloud-environments__steps">
          @for (phase of setup.phases; track phase.name) {
            <li [class.cloud-environments__step--longest]="phase.longest">
              <span>{{ phase.label }}</span>
              <span class="duration">{{ phase.duration }}</span>
            </li>
          }
        </ol>
      }
      @if (failures().length > 0) {
        <div data-section-footer class="failures">
          @for (failure of failures(); track failure.key) {
            <app-inline-alert
              tone="warning"
              role="alert"
              [heading]="failures().length > 1 || sheet().images.length > 1 ? failure.name : ''"
            >
              <p>{{ failure.reason }}</p>
              @if (failure.outputTail) {
                <pre class="cloud-environments__output" tabindex="0">{{ failure.outputTail }}</pre>
              }
            </app-inline-alert>
          }
        </div>
      }
    </app-settings-section>
  `,
  styles: `
    .cloud-environments__source {
      padding: 14px 16px;
      overflow-wrap: anywhere;
    }

    .cloud-environments__steps {
      display: grid;
      gap: 8px;
      margin: 0 16px 16px;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      gap: 16px;
      justify-content: space-between;
      color: var(--muted);
      font-size: 13px;
    }

    .duration {
      flex: none;
      font-variant-numeric: tabular-nums;
    }

    .cloud-environments__step--longest {
      color: var(--text);
      font-weight: 600;
    }

    .failures {
      display: grid;
      gap: var(--space-2);
    }

    p {
      margin: 0;
    }

    .cloud-environments__output {
      max-height: 240px;
      margin: var(--space-2) 0 0;
      overflow: auto;
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositorySetup {
  readonly sheet = input.required<CloudEnvironmentSheet>();

  protected readonly notes = computed(() => this.sheet().setup.notes.join("\n"));
  protected readonly failures = computed(() =>
    this.sheet().images.flatMap((image) => {
      const failure = image.recipePreparation?.failure;
      return failure ? [{ key: image.profileKey, name: snapshotName(image), ...failure }] : [];
    }),
  );
}
