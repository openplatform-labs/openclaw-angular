import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import {
  createSaveIndicator,
  type SaveIndicatorInput,
} from "../../pages/config/shell/save-indicator";
import { Button } from "../../shared/ui/button";
import { Spinner } from "../../shared/ui/spinner";

/**
 * Says how the automatic save of the gateway configuration goes, and offers what can be done when
 * it stopped. Nothing while there is nothing to say.
 *
 *     <openclaw-settings-save-indicator [state]="saveState()" />
 *
 * `createSaveIndicatorInput(context)` makes the state. In the settings LazySettingsFeedback shows
 * it below the page.
 */
@Component({
  selector: "openclaw-settings-save-indicator",
  imports: [Button, Spinner],
  template: `
    @if (view(); as view) {
      @if (view.kind === "failure") {
        <div
          class="settings-save-indicator settings-save-indicator--failure"
          role="status"
          aria-live="polite"
          [class.settings-save-indicator--retrying]="view.retrying"
          [attr.aria-busy]="view.busy ? 'true' : null"
        >
          <span class="settings-save-indicator__title">{{ view.text }}</span>
          @if (view.reason) {
            <p class="settings-save-indicator__reason">{{ view.reason }}</p>
          }
          <div class="settings-save-indicator__actions">
            @for (action of view.actions; track action.name) {
              @if (action.name === "retry") {
                <!-- It keeps the focus while the retry runs. -->
                <button
                  appButton
                  type="button"
                  class="settings-save-indicator__action primary"
                  [attr.aria-disabled]="action.disabled ? 'true' : null"
                  [attr.tabindex]="action.disabled ? -1 : null"
                  (click)="action.disabled || action.run()"
                >
                  {{ action.label }}
                </button>
              } @else {
                <button
                  appButton
                  type="button"
                  kind="ghost"
                  class="settings-save-indicator__action"
                  [disabled]="action.disabled"
                  (click)="action.run()"
                >
                  {{ action.label }}
                </button>
              }
            }
          </div>
        </div>
      } @else {
        <div
          class="settings-save-indicator"
          role="status"
          aria-live="polite"
          [class.settings-save-indicator--transient]="transient()"
          [class.settings-save-indicator--saved]="view.kind === 'saved'"
          [attr.aria-busy]="view.busy ? 'true' : null"
        >
          @if (view.kind === "applying") {
            <app-spinner class="settings-save-indicator__spinner" [size]="12" />
          }
          @if (view.text) {
            <span [class.settings-save-indicator__failure]="view.kind === 'conflict'">{{
              view.text
            }}</span>
          }
          @for (action of view.actions; track action.name) {
            <button
              appButton
              type="button"
              kind="tertiary"
              class="settings-save-indicator__action settings-save-indicator__action--line"
              [class.settings-save-indicator__apply]="action.name === 'apply'"
              [disabled]="action.disabled"
              (click)="action.run()"
            >
              {{ action.label }}
            </button>
          }
        </div>
      }
    }
    @if (indicator.commandError(); as error) {
      <p class="settings-save-indicator__error" role="alert">{{ error }}</p>
    }
  `,
  styleUrl: "./settings-save-indicator.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsSaveIndicator {
  readonly state = input.required<SaveIndicatorInput>();

  protected readonly indicator = createSaveIndicator(this.state);
  protected readonly view = this.indicator.view;
  protected readonly transient = computed(() => {
    const kind = this.view()?.kind;
    return kind === "saving" || kind === "saved";
  });
}
