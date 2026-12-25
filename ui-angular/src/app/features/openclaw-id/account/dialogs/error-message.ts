import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import type { OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";

registerEnglishCatalog(registerOpenClawIdEnglish);

/**
 * What went wrong, with the redacted text of the Gateway behind "Technical details". Put it in an
 * element with `role="alert"`, for example `app-inline-alert tone="danger"`.
 */
@Component({
  selector: "app-openclaw-id-error",
  imports: [TranslatePipe],
  template: `
    @let failure = error();
    <div>{{ failure.message }}</div>
    @if (failure.detail) {
      <details>
        <summary>{{ "openclawId.technicalDetails" | t }}</summary>
        <div>{{ failure.detail }}</div>
      </details>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    details {
      margin-block-start: 4px;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);

      > div {
        margin-block-start: 4px;
        user-select: text;
      }
    }

    summary {
      width: fit-content;
      border-radius: var(--radius-sm);
      cursor: var(--cursor-action);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenClawIdErrorMessage {
  readonly error = input.required<OpenClawIdUiError>();
}
