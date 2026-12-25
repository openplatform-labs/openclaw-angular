import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  untracked,
  viewChild,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsTextarea } from "../../../shared/carbon/elements/textarea";
import type { SettingsRowStatus } from "../../../shared/settings-kit/row-inputs";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { wakeWordsOf } from "./wake-words";

registerEnglishCatalog(registerSettingsEnglish);

/** The words that wake every device of this gateway, one in each line. Saves while typing. */
@Component({
  selector: "app-wake-words-editor",
  imports: [Button, CdsTextarea, InlineAlert, SettingsRow, SettingsSection, TranslatePipe],
  template: `
    @let title = "configPage.deviceTalk.triggerWords" | t;
    <app-settings-section [heading]="title">
      <app-settings-row
        setting="talkPage.triggerWords"
        stacked
        [label]="title"
        [description]="'configPage.deviceTalk.triggerWordsHint' | t"
        [status]="status()"
      >
        @if (words.state().kind === "unavailable") {
          <span class="unavailable">{{ "configPage.deviceTalk.triggerWordsUnavailable" | t }}</span>
        } @else {
          <div class="frame">
            <cds-textarea
              #field
              hideLabel
              [label]="title"
              [rows]="4"
              [value]="text()"
              [disabled]="words.state().kind !== 'ready'"
              [attr.aria-busy]="words.state().kind === 'loading' ? 'true' : null"
              (valueChange)="words.edit($event)"
            />
          </div>
        }
      </app-settings-row>
      @if (failure(); as failure) {
        <app-inline-alert #alert data-section-footer tone="danger">
          {{ failure.message }}
          <button
            appButton
            data-alert-action
            type="button"
            kind="tertiary"
            [busy]="failure.busy"
            [disabled]="failure.disabled"
            (click)="retry()"
          >
            {{ "common.retry" | t }}
          </button>
        </app-inline-alert>
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    /* The frame that Carbon draws around its other fields, but not yet around this one. */
    .frame {
      box-sizing: border-box;
      width: 100%;
      overflow: hidden;
      border: 1px solid transparent;
      border-radius: 0.25rem;
      background:
        linear-gradient(var(--cds-field), var(--cds-field)) padding-box,
        linear-gradient(
            to bottom,
            var(--cds-border-subtle) calc(100% - 4px),
            var(--cds-border-strong) 100%
          )
          border-box;
    }

    cds-textarea {
      --cds-field: transparent;
      --cds-border-strong: transparent;

      width: 100%;
      /* The space that Carbon keeps for a help text, also without one. */
      margin-block-end: -0.25rem;
    }

    .unavailable {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WakeWordsEditor {
  protected readonly words = wakeWordsOf(inject(APPLICATION_CONTEXT).gateway);
  private readonly field = viewChild<ElementRef<HTMLElementTagNameMap["cds-textarea"]>>("field");
  private readonly alert = viewChild<string, ElementRef<HTMLElement>>("alert", {
    read: ElementRef,
  });

  protected readonly text = computed(() => {
    const state = this.words.state();
    return state.kind === "ready" ? state.text : "";
  });
  protected readonly status = computed((): SettingsRowStatus | null => {
    if (this.words.saving()) {
      return "saving";
    }
    const state = this.words.state();
    return state.kind === "ready" && state.phase === "saved" ? "saved" : null;
  });
  protected readonly failure = computed(() => {
    const state = this.words.state();
    if (state.kind === "load-failed") {
      return { message: state.error, busy: state.retrying, disabled: false };
    }
    return state.kind === "ready" && state.phase === "failed"
      ? { message: state.error, busy: false, disabled: !this.words.connected() }
      : null;
  });

  constructor() {
    const injector = inject(Injector);
    inject(DestroyRef).onDestroy(this.words.open());
    // The message goes away with its button. Runs before the view changes.
    effect(() => {
      if (this.failure()) {
        return;
      }
      const alert = untracked(this.alert)?.nativeElement;
      if (alert?.contains(document.activeElement)) {
        afterNextRender(() => this.field()?.nativeElement.focus(), { injector });
      }
    });
  }

  protected retry(): void {
    if (this.words.state().kind === "load-failed") {
      this.words.reload();
    } else {
      this.words.retry();
    }
  }
}
