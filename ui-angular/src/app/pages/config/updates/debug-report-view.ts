import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  viewChild,
} from "@angular/core";
import copy from "@carbon/icons/es/copy/16.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createDebugReport } from "./debug-report";

/** Reads, shows and copies the report about one update. */
@Component({
  selector: "app-debug-report",
  imports: [Button, InlineAlert, RetryAction, TranslatePipe],
  template: `
    @let shown = report.view();
    @if (shown.kind === "open") {
      <div class="field updates-report-preview">
        <label for="updates-report">{{ "updates.history.report.preview" | t }}</label>
        <p id="updates-report-hint" class="muted">{{ "updates.history.report.hint" | t }}</p>
        <textarea
          #text
          id="updates-report"
          aria-describedby="updates-report-hint"
          readonly
          rows="12"
          [value]="shown.text"
          (focus)="text.select()"
        ></textarea>
        <div class="updates-actions">
          <button appButton type="button" kind="tertiary" (click)="close()">
            {{ "updates.history.report.close" | t }}
          </button>
          <button appButton type="button" (click)="report.copy()">
            {{ "updates.history.report.copyAgain" | t }}
          </button>
          <span role="status">{{ shown.status }}</span>
        </div>
      </div>
    } @else {
      @if (shown.kind === "failed") {
        <app-inline-alert tone="danger">
          {{ shown.message }}
          <app-retry-action data-alert-action (retry)="open()" />
        </app-inline-alert>
      } @else {
        <button
          #opener
          appButton
          type="button"
          kind="ghost"
          [icon]="copyIcon"
          [busy]="shown.kind === 'preparing'"
          (click)="open()"
        >
          {{ "updates.history.report.copy" | t }}
        </button>
      }
      <span class="sr-only" role="status">{{
        shown.kind === "preparing" ? ("updates.history.report.preparing" | t) : ""
      }}</span>
    }
  `,
  host: { class: "updates-report" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugReportView {
  readonly client = input.required<GatewayBrowserClient>();
  readonly runId = input.required<string>();

  protected readonly report = createDebugReport(() => ({
    client: this.client(),
    runId: this.runId(),
  }));
  protected readonly copyIcon = copy;
  private readonly injector = inject(Injector);
  private readonly text = viewChild<ElementRef<HTMLTextAreaElement>>("text");
  private readonly opener = viewChild<unknown, ElementRef<HTMLButtonElement>>("opener", {
    read: ElementRef,
  });

  protected async open(): Promise<void> {
    await this.report.open();
    this.focusLater(this.text);
  }

  protected close(): void {
    this.report.close();
    this.focusLater(this.opener);
  }

  /** The control that was used is gone then. The focus goes on, unless the person moved it. */
  private focusLater(target: () => ElementRef<HTMLElement> | undefined): void {
    afterNextRender(
      () => {
        const element = target()?.nativeElement;
        if (element && element.ownerDocument.activeElement === element.ownerDocument.body) {
          element.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
