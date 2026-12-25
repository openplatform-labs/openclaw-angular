import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createTemplateScripts } from "../state/template-scripts";

registerEnglishCatalog(registerSettingsEnglish);

/** Scripts that a template brought along. Each has to be read before it can be enabled. */
@Component({
  selector: "app-agent-template-scripts",
  imports: [Button, InlineAlert, SettingsSection, SettingsStatus, TranslatePipe],
  template: `
    @if (scripts.listError(); as message) {
      <app-inline-alert tone="danger">
        {{ message }}
        <button
          appButton
          data-alert-action
          type="button"
          kind="tertiary"
          [attr.aria-label]="'agents.files.retryScripts' | t"
          (click)="scripts.retryList()"
        >
          {{ "common.retry" | t }}
        </button>
      </app-inline-alert>
    }
    @if (scripts.rows().length > 0) {
      <app-settings-section
        [heading]="'agents.files.scriptsTitle' | t"
        [description]="'agents.files.scriptsHint' | t"
      >
        @for (script of scripts.rows(); track script.path) {
          <div class="script" [attr.data-script]="script.path">
            <div class="head">
              <code>{{ script.path }}</code>
              @if (script.canReview) {
                <button
                  appButton
                  type="button"
                  kind="tertiary"
                  data-focus="review"
                  [busy]="script.busy"
                  (click)="review(script.path)"
                >
                  {{ "agents.files.scriptReview" | t }}
                </button>
              }
              @if (script.enabled) {
                <app-settings-status
                  role="status"
                  kind="ok"
                  [label]="'agents.files.scriptEnabled' | t"
                />
              }
            </div>
            @if (script.content !== undefined) {
              <pre
                dir="ltr"
                tabindex="0"
                role="region"
                data-focus="content"
                [attr.aria-label]="script.path"
              ><code>{{ script.content }}</code></pre>
              @if (script.canEnable) {
                <div class="actions">
                  <button
                    appButton
                    type="button"
                    kind="ghost"
                    [disabled]="script.busy"
                    (click)="cancel(script.path)"
                  >
                    {{ "common.cancel" | t }}
                  </button>
                  <button
                    appButton
                    type="button"
                    [busy]="script.busy"
                    (click)="enable(script.path)"
                  >
                    {{ "agents.files.scriptEnable" | t }}
                  </button>
                </div>
              }
            }
            @if (script.problem; as problem) {
              <app-inline-alert tone="danger">{{ problem }}</app-inline-alert>
            }
          </div>
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .script {
      display: grid;
      gap: var(--space-3);
      min-width: 0;
      padding: var(--space-3) var(--space-4);
    }

    .head {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      justify-content: space-between;
      min-height: 32px;

      > code {
        min-width: 0;
        overflow-wrap: anywhere;
      }
    }

    code {
      font-family: var(--mono);
      font-size: 12px;
    }

    pre {
      max-height: 40vh;
      margin: 0;
      padding: var(--space-3);
      overflow: auto;
      border-radius: var(--radius-md);
      background: var(--bg);
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentTemplateScripts {
  /** Null while there is no agent, or no right to write its files. */
  readonly agentId = input<string | null>(null);

  protected readonly scripts = createTemplateScripts({ agentId: () => this.agentId() });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected async review(path: string): Promise<void> {
    await this.scripts.review(path);
    this.keepFocus(path);
  }

  protected async enable(path: string): Promise<void> {
    await this.scripts.enable(path);
    this.keepFocus(path);
  }

  protected cancel(path: string): void {
    this.scripts.cancel(path);
    this.keepFocus(path);
  }

  /** The button that was pressed goes away with its step. The focus stays at the same script. */
  private keepFocus(path: string): void {
    const { activeElement, body } = this.host.ownerDocument;
    if (activeElement !== body && !this.host.contains(activeElement)) {
      return;
    }
    afterNextRender(
      () => {
        if (this.host.ownerDocument.activeElement !== body) {
          return;
        }
        const row = [...this.host.querySelectorAll<HTMLElement>("[data-script]")].find(
          (element) => element.dataset["script"] === path,
        );
        row
          ?.querySelector<HTMLElement>("[data-focus='content'], [data-focus='review']")
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
