import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ModelProviderRowMessage } from "@ui/pages/model-providers/config-mutation.ts";
import { DocsLink } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** What the last change of a provider, an account or the defaults led to. */
@Component({
  selector: "app-provider-message",
  imports: [DocsLink, InlineAlert],
  template: `
    @if (message(); as message) {
      <app-inline-alert [tone]="message.kind === 'error' ? 'danger' : message.kind">
        {{ message.text }}
        @if (message.help; as help) {
          <app-docs-link [url]="help.url">{{ help.label }}</app-docs-link>
        }
      </app-inline-alert>
      @if (message.warning; as warning) {
        <app-inline-alert tone="warning" role="status">{{ warning }}</app-inline-alert>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-width: 0;

      &:not(:has(> *)) {
        display: none;
      }
    }

    app-inline-alert {
      white-space: pre-line;
    }

    /* Not for the lines in the template of the link. */
    app-docs-link {
      white-space: normal;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderMessage {
  readonly message = input.required<ModelProviderRowMessage | null | undefined>();
}
