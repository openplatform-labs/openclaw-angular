import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import type { ControlUiSurface } from "@openclaw-src/plugin-sdk/control-ui.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { SettingsRow } from "../../settings-kit/settings-row";
import { SettingsSection } from "../../settings-kit/settings-section";
import { SettingsSelect } from "../../settings-kit/settings-select";
import { Button } from "../../ui/button";
import { loadPluginView } from "../view/plugin-surface";
import { CUSTOM_UI_DISABLED, PluginUiDisabled } from "./plugin-ui-disabled";

type Operation = { readonly revision: number; readonly error?: string };

/**
 * Which plugin draws each part of the interface, and what went wrong with their code. It draws
 * nothing while no plugin of the gateway adds to the interface.
 */
@Component({
  selector: "openclaw-plugin-manager",
  imports: [Button, PluginUiDisabled, SettingsRow, SettingsSection, SettingsSelect, TranslatePipe],
  template: `
    @if (shown()) {
      <app-settings-section [heading]="'pluginUi.customize' | t">
        <app-settings-row stacked="narrow" [label]="'pluginUi.selectionScope' | t">
          <div class="controls">
            @if (plugins().canReload) {
              <button
                appButton
                type="button"
                kind="tertiary"
                size="sm"
                [busy]="reloading()"
                (click)="reload()"
              >
                {{ "pluginUi.reload" | t }}
              </button>
            }
            <button
              appButton
              type="button"
              kind="tertiary"
              size="sm"
              [busy]="refreshing()"
              (click)="retry()"
            >
              {{ "common.retry" | t }}
            </button>
          </div>
        </app-settings-row>
        @for (entry of surfaces(); track entry.surface) {
          <app-settings-row stacked="narrow" [label]="entry.label">
            <div class="controls">
              <app-settings-select
                [options]="entry.options"
                [value]="entry.selected"
                (valueChange)="select(entry.surface, $event)"
              />
              <button
                appButton
                type="button"
                kind="tertiary"
                size="sm"
                [attr.aria-label]="'pluginUi.keepViewFor' | t: { surface: entry.label }"
                (click)="keep(entry.surface)"
              >
                {{ "pluginUi.keepView" | t }}
              </button>
            </div>
          </app-settings-row>
        }
        @for (error of errors(); track error.pluginId) {
          <app-settings-row
            stacked
            [attr.role]="error.disabled ? 'status' : 'alert'"
            [label]="error.title"
            [description]="error.title === error.pluginId ? null : error.pluginId"
          >
            @if (error.disabled) {
              <div><app-plugin-ui-disabled [pluginId]="error.pluginId" /></div>
            } @else {
              <span class="message">{{ error.message }}</span>
            }
          </app-settings-row>
        }
        @if (failure(); as message) {
          <app-settings-row role="alert" [label]="message" />
        }
      </app-settings-section>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    app-settings-select {
      flex: 1 1 180px;
    }

    .message {
      color: var(--danger);
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginManager {
  /** The known plugins, whose names stand beside their errors. */
  readonly inventory = input<readonly PluginCatalogItem[]>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly plugins = storeSignal(this.context.plugins, () => this.context.plugins);
  private readonly connection = storeSignal(
    this.context.gateway,
    () => this.context.gateway.connectionRevision,
    { equal: Object.is },
  );
  private readonly replacements = computed(() => this.plugins().registrations("replacements"));
  protected readonly surfaces = computed(() => {
    const plugins = this.plugins();
    const replacements = this.replacements();
    return [...new Set(replacements.map(({ value }) => value.surface))].map((surface) => ({
      surface,
      label: t(`pluginUi.surface.${surface}`),
      selected: plugins.selectedReplacement(surface)?.key ?? "",
      options: [
        { value: "", label: t("pluginUi.builtin") },
        ...replacements
          .filter(({ value }) => value.surface === surface)
          .map(({ key, pluginId, value }) => ({
            value: key,
            label: `${value.label} (${pluginId})`,
          })),
      ],
    }));
  });
  protected readonly errors = computed(() =>
    this.plugins().errors.map(({ pluginId, code, message }) => ({
      pluginId,
      message,
      disabled: code === CUSTOM_UI_DISABLED,
      title: this.nameOf(pluginId),
    })),
  );
  protected readonly shown = computed(() => {
    const plugins = this.plugins();
    return (
      this.replacements().length > 0 ||
      plugins.errors.length > 0 ||
      (plugins.hasPlugins && plugins.canReload)
    );
  });

  /** The connection whose reload or retry is running. Another connection ends the wait. */
  private readonly reloadRevision = signal<number | null>(null);
  private readonly refreshRevision = signal<number | null>(null);
  protected readonly reloading = computed(() => this.reloadRevision() === this.connection());
  protected readonly refreshing = computed(() => this.refreshRevision() === this.connection());
  /** The latest reload or retry. Only its failure is worth a message. */
  private readonly operation = signal<Operation | null>(null);
  protected readonly failure = computed(() => {
    const operation = this.operation();
    return !this.reloading() && operation?.revision === this.connection()
      ? operation.error
      : undefined;
  });

  constructor() {
    effect(() => {
      this.connection();
      untracked(() => this.reloadRevision.set(null));
    });
  }

  protected reload(): void {
    if (!this.reloading()) {
      this.run(this.reloadRevision, () => this.context.plugins.reload());
    }
  }

  protected retry(): void {
    if (!this.refreshing()) {
      this.run(this.refreshRevision, () => this.context.plugins.refresh());
    }
  }

  protected select(surface: ControlUiSurface, key: string): void {
    this.context.plugins.selectReplacement(surface, key || null);
    if (key) {
      // The place itself loads it again, and handles a failure.
      loadPluginView().catch(() => undefined);
    }
  }

  /** Stores what is shown now, also when it is only the default. */
  protected keep(surface: ControlUiSurface): void {
    const { plugins } = this.context;
    plugins.selectReplacement(surface, plugins.selectedReplacement(surface)?.key ?? null);
    showToast({ severity: "success", message: t("pluginUi.viewKept") });
  }

  private run(running: typeof this.reloadRevision, start: () => Promise<void>): void {
    const revision = this.context.gateway.connectionRevision;
    const operation: Operation = { revision };
    running.set(revision);
    this.operation.set(operation);
    const settle = (error?: string) => {
      if (running() === revision) {
        running.set(null);
      }
      if (error !== undefined && this.operation() === operation) {
        this.operation.set({ revision, error });
      }
    };
    start().then(
      () => settle(),
      (error: unknown) => settle(formatUiError(error)),
    );
  }

  private nameOf(pluginId: string): string {
    const plugin =
      pluginId === "host"
        ? undefined
        : this.inventory()?.find((item) => item.installed && item.id === pluginId);
    return plugin?.name.trim() || pluginId;
  }
}
