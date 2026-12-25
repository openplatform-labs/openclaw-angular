import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { Button } from "../../../shared/ui/button";
import { ErrorDetails } from "../../../shared/ui/error-details";
import { createCronScratchEditor } from "./scratch-editor";

/** What an automation noted for its next run. Nothing is read before somebody asks for it. */
@Component({
  selector: "app-cron-scratch",
  imports: [Button, CdsButton, ErrorDetails, SettingsDisclosure, TranslatePipe],
  template: `
    @if (scratch.available()) {
      <app-settings-disclosure
        class="cron-scratch"
        kind="group"
        [label]="'cron.scratch.title' | t"
        [description]="'cron.scratch.help' | t"
      >
        <div class="content" [attr.aria-busy]="scratch.pending() !== null">
          <div>
            <button
              appButton
              type="button"
              kind="tertiary"
              data-test-id="cron-scratch-load"
              [disabled]="!scratch.canLoad() && !loading()"
              [busy]="loading()"
              (click)="scratch.load()"
            >
              {{ (scratch.snapshot() ? "cron.scratch.reload" : "cron.scratch.load") | t }}
            </button>
          </div>
          @if (scratch.snapshot(); as snapshot) {
            @if (!snapshot.exists) {
              <p>{{ "cron.scratch.empty" | t }}</p>
            }
            <label
              >{{ "cron.scratch.content" | t }}
              <textarea
                class="settings-input"
                rows="8"
                spellcheck="false"
                aria-describedby="cron-scratch-limit"
                [value]="scratch.draft()"
                [readOnly]="!scratch.canEdit()"
                [attr.maxlength]="snapshot.maxBytes"
                [attr.aria-invalid]="scratch.sizeBytes() > snapshot.maxBytes"
                (input)="edit($event)"
              ></textarea>
            </label>
            <p id="cron-scratch-limit" [class.error]="scratch.sizeBytes() > snapshot.maxBytes">
              {{ limit() }}
            </p>
            @if (scratch.redacted()) {
              <p>{{ "cron.scratch.redacted" | t }}</p>
            }
            <div class="actions">
              <button
                appButton
                type="button"
                data-test-id="cron-scratch-save"
                [disabled]="!scratch.canSave() && scratch.pending() !== 'save'"
                [busy]="scratch.pending() === 'save'"
                (click)="scratch.save()"
              >
                {{ "cron.scratch.save" | t }}
              </button>
              <cds-button
                kind="danger-ghost"
                size="sm"
                data-test-id="cron-scratch-remove"
                [disabled]="!scratch.canRemove()"
                (click)="scratch.canRemove() && scratch.remove()"
                >{{ "cron.scratch.clear" | t }}</cds-button
              >
            </div>
          }
          <div role="status">
            @if (scratch.failure(); as failure) {
              <p class="error">{{ failure.message }}</p>
              @if (failure.details; as details) {
                <app-error-details [error]="details" />
              }
            }
            @if (scratch.message()) {
              <p>{{ scratch.message() }}</p>
            }
          </div>
        </div>
      </app-settings-disclosure>
    }
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "./scratch-view.css"],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronScratch {
  readonly jobId = input.required<string>();
  /** Defaults to the one of the application. */
  readonly gateway = input<ApplicationGateway | null>();

  protected readonly scratch = createCronScratchEditor({
    jobId: this.jobId,
    gateway: () => this.gateway() ?? null,
  });
  protected readonly loading = computed(() => {
    const pending = this.scratch.pending();
    return pending === "load" || pending === "reload";
  });
  protected readonly limit = computed(() =>
    t("cron.scratch.limit", {
      bytes: String(this.scratch.sizeBytes()),
      max: String(this.scratch.snapshot()?.maxBytes),
    }),
  );

  protected edit({ target }: Event): void {
    if (target instanceof HTMLTextAreaElement) this.scratch.setDraft(target.value);
  }
}
