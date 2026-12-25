import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createRetryFocus, type ConfigReadState } from "../shell/config-readiness";

/** Says why a part of the page has no settings to show yet. It is empty when they are there. */
@Component({
  selector: "app-config-read-notice",
  imports: [CdsButton, InlineAlert, SettingsEmpty, SettingsSkeleton, TranslatePipe],
  template: `
    <div #region tabindex="-1">
      @let read = state();
      @switch (read.kind) {
        @case ("restricted") {
          <app-settings-empty live [message]="read.message" />
        }
        @case ("disconnected") {
          <app-settings-empty live [message]="read.message" />
        }
        @case ("loading") {
          <app-settings-skeleton [rows]="2" />
        }
        @case ("error") {
          <app-inline-alert tone="danger">
            {{ read.message }}
            @if (read.retry; as retryRead) {
              <cds-button
                #retryButton
                data-alert-action
                size="sm"
                kind="tertiary"
                (click)="retry(retryRead)"
                >{{ "common.retry" | t }}</cds-button
              >
            }
          </app-inline-alert>
        }
      }
    </div>
  `,
  host: {
    "[style.display]": "'block'",
    // Empty it holds the focus during a retry, but takes no gap between its neighbours.
    "[style.position]": 'state().kind === "ready" ? "absolute" : null',
  },
  styles: `
    div:focus {
      outline: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigReadNotice {
  readonly state = input.required<ConfigReadState>();

  private readonly region = viewChild.required<ElementRef<HTMLElement>>("region");
  private readonly retryButton = viewChild("retryButton", { read: ElementRef<HTMLElement> });
  private readonly focus = createRetryFocus();

  constructor() {
    afterRenderEffect(() => {
      const button = this.retryButton();
      if (button) this.focus.restore(button.nativeElement);
    });
  }

  protected retry(read: () => void): void {
    this.focus.hold(this.region().nativeElement);
    read();
  }
}
