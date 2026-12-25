import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModelPicker } from "../../../shared/model/model-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { createConfigReadState } from "../shell/config-readiness";
import { injectConfigProps } from "./config-props";
import { ConfigReadNotice } from "./config-read-notice";
import { createSessionObserverState } from "./session-observer-state";

/** The digests about running sessions, and the small model that writes them. */
@Component({
  selector: "app-session-observer",
  imports: [
    ConfigReadNotice,
    ModelPicker,
    SettingsGroup,
    SettingsRow,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    @if (props().configReadAccess !== "denied" && props().appearanceDataRequested) {
      @if (read().kind !== "ready") {
        <app-config-read-notice [state]="read()" />
      } @else if (displayReady()) {
        <app-settings-group>
          <app-settings-toggle-row
            setting="gateway.controlUi.sessionObserver"
            [label]="'configView.sessionObserver.toggle' | t"
            [description]="'configView.sessionObserver.toggleHint' | t"
            [checked]="observer.enabled()"
            [pending]="!props().configLoaded"
            [disabled]="observer.toggleDisabled()"
            [status]="observer.saving() === 'enabled' ? 'saving' : null"
            [error]="observer.enabledFailure()"
            (checkedChange)="observer.setEnabled($event)"
          />
          <app-settings-row
            setting="appearance.sessionObserverModel"
            [label]="'configView.sessionObserver.modelPicker' | t"
            [pending]="!props().configLoaded"
            [status]="observer.saving() === 'model' ? 'saving' : null"
            [error]="observer.modelFailure()"
          >
            <span data-row-description
              >{{
                (observer.modelsUnavailable()
                  ? "configView.sessionObserver.modelCatalogUnavailable"
                  : "configView.sessionObserver.modelPickerHint"
                ) | t
              }}<br />{{ observer.resolvedLabel() }}</span
            >
            <app-model-picker
              [label]="'configView.sessionObserver.modelPicker' | t"
              [options]="observer.options()"
              [value]="observer.value()"
              [disabled]="observer.modelDisabled()"
              (valueChange)="observer.setModel($event)"
            />
          </app-settings-row>
        </app-settings-group>
        <p class="settings-section__desc settings-section__scope">
          {{ "configView.sessionObserver.scope" | t }}
        </p>
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    app-model-picker {
      width: 220px;
      max-width: 100%;
    }

    @media (max-width: 640px) {
      app-model-picker {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionObserver {
  protected readonly props = injectConfigProps();
  protected readonly observer = createSessionObserverState(this.props);
  protected readonly displayReady = computed(
    () => this.props().configLoaded || this.props().loading,
  );
  protected readonly read = createConfigReadState(this.props, this.displayReady);
}
