import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { Spinner } from "../../../shared/ui/spinner";
import { WorktreesState } from "../state/worktrees-state.service";
import { ReferenceField } from "./reference-field";

/** What a new worktree is made from. */
@Component({
  selector: "app-worktree-create-form",
  imports: [
    Button,
    CdsTextInput,
    ReferenceField,
    SettingsRow,
    SettingsSection,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <app-settings-section>
      <app-settings-row [label]="'worktrees.repo' | t">
        <app-worktree-reference-field
          fieldId="worktrees-create-repo"
          [label]="'worktrees.repo' | t"
          [customLabel]="'worktrees.customRepository' | t"
          [value]="state.createRepoRoot()"
          [choice]="state.repositoryChoice"
          [disabled]="state.draftDisabled()"
        />
      </app-settings-row>
      <app-settings-row [label]="'worktrees.name' | t">
        <cds-text-input
          class="worktrees-name"
          hideLabel
          size="sm"
          autocomplete="off"
          [label]="'worktrees.name' | t"
          [placeholder]="'worktrees.namePlaceholder' | t"
          [value]="state.createName()"
          [disabled]="state.draftDisabled()"
          (valueChange)="state.setCreateName($event)"
        />
      </app-settings-row>
      <app-settings-row [label]="'worktrees.baseBranch' | t">
        <span data-row-label class="worktrees-refreshing" role="status">
          @if (state.createBranchesRefreshing()) {
            <app-spinner [size]="14" /><span class="sr-only">{{ "common.refreshing" | t }}</span>
          }
        </span>
        <app-worktree-reference-field
          fieldId="worktrees-base-ref"
          [label]="'worktrees.baseBranch' | t"
          [customLabel]="'worktrees.customRef' | t"
          [value]="state.createBaseRef()"
          [choice]="state.baseRefChoice"
          [loading]="state.createBranchesRefreshing()"
          [disabled]="state.draftDisabled()"
        />
      </app-settings-row>
      <app-settings-row [label]="'worktrees.newWorktree' | t">
        <button
          appButton
          type="button"
          class="worktrees-create"
          [busy]="state.draftDisabled()"
          [disabled]="!state.canCreate() && !state.draftDisabled()"
          (click)="state.create()"
        >
          {{ "common.create" | t }}
        </button>
      </app-settings-row>
    </app-settings-section>
  `,
  styles: `
    app-worktree-create-form {
      display: block;
      margin-block-start: var(--space-4);

      .worktrees-refreshing {
        display: inline-flex;
        margin-inline-start: var(--space-2);
        vertical-align: -2px;
      }

      /* The fields of the rows have one width. */
      .settings-row__control > :is(app-worktree-reference-field, .worktrees-name) {
        width: 280px;
        max-width: 100%;
      }

      @media (max-width: 640px) {
        .settings-row__control:has(> :is(app-worktree-reference-field, .worktrees-name)) {
          flex: 1 1 100%;
          max-width: none;

          > :is(app-worktree-reference-field, .worktrees-name) {
            width: 100%;
          }
        }
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorktreeCreateForm {
  protected readonly state = inject(WorktreesState);
}
