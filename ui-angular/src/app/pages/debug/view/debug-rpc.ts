import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { JsonView } from "../../../shared/content-views/json-view";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../../shared/settings-kit/settings-select";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { DebugPageStore } from "../state/debug-page.store";

/** Sends any method to the gateway. The answer names the method it belongs to. */
@Component({
  selector: "app-debug-rpc",
  imports: [
    Button,
    JsonView,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [heading]="'debug.manualRpcTitle' | t"
      [description]="'debug.manualRpcSubtitle' | t"
    >
      <app-settings-row info stacked="narrow" [label]="'debug.method' | t">
        <app-settings-select class="method" [options]="methods()" [(value)]="rpc.method" />
      </app-settings-row>
      <app-settings-row info stacked [label]="'debug.paramsJson' | t">
        <textarea
          #params
          class="settings-input"
          rows="6"
          [attr.aria-label]="'debug.paramsJson' | t"
          [value]="rpc.params()"
          (input)="rpc.params.set(params.value)"
        ></textarea>
      </app-settings-row>
      <app-settings-row info [label]="'common.call' | t">
        <button
          appButton
          type="button"
          class="debug-call"
          [busy]="rpc.pending()"
          [disabled]="!store.connected() || !rpc.method()"
          (click)="rpc.call()"
        >
          {{ "common.call" | t }}
        </button>
      </app-settings-row>
      @if (rpc.outcome(); as outcome) {
        <div
          class="settings-row settings-row--stacked outcome"
          data-settings-info
          [attr.role]="outcome.ok ? null : 'alert'"
        >
          <span class="settings-row__title">{{ outcome.method }}</span>
          @if (outcome.ok) {
            <app-settings-status kind="ok" [label]="'common.ok' | t" />
            <app-json-view
              [label]="outcome.method + ': ' + ('common.ok' | t)"
              [value]="outcome.result"
            />
          } @else {
            <app-settings-status kind="danger" [label]="'debug.callFailed' | t" />
            <pre
              class="code-block"
              role="group"
              tabindex="0"
              [attr.aria-label]="outcome.method + ': ' + ('debug.callFailed' | t)"
              >{{ outcome.error }}</pre>
          }
        </div>
      }
    </app-settings-section>
  `,
  styleUrl: "../../../shared/config-form/styles/field.css",
  styles: `
    :host {
      display: contents;
    }

    .method {
      width: 320px;
    }

    .outcome > .settings-row__title {
      font-family: var(--mono);
    }

    pre {
      margin: 0;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    @media (max-width: 640px) {
      .method {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugRpc {
  protected readonly store = inject(DebugPageStore);
  protected readonly rpc = this.store.rpc;
  protected readonly methods = computed((): SettingsSelectOption[] => [
    ...(this.rpc.method() ? [] : [{ value: "", label: t("debug.selectMethod"), disabled: true }]),
    ...this.store.methods().map((method) => ({ value: method, label: method })),
  ]);
}
