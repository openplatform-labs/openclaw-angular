import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerTemplateCreatorEnglish } from "@ui/i18n/locales/en-template-creator.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { creatorReview } from "../../templates-mounts";
import {
  createTemplateCreatorInlineReview,
  createTemplateCreatorSidebarReview,
} from "../creator-placement";

registerEnglishCatalog(registerTemplateCreatorEnglish);

/**
 * The template draft of a chat, below its messages:
 *
 *     <app-template-creator-review [sessionKey]="sessionKey()" />
 *
 * Draws nothing without a draft, and nothing when a tool call in the transcript shows it.
 */
@Component({
  selector: "app-template-creator-review",
  imports: [ChatImportBoundary, TranslatePipe],
  template: `
    @if (flow(); as flow) {
      <div class="chat-template-review">
        <app-chat-import-boundary inline [source]="view" [inputs]="{ flow }" [fallback]="loading" />
      </div>
    }
    <ng-template #loading>
      <p role="status">{{ "common.loading" | t }}</p>
    </ng-template>
  `,
  styles: `
    :host {
      display: contents;
    }

    .chat-template-review {
      grid-column: 1;
      width: min(620px, 100%);
      margin: 16px auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateCreatorReviewPlacement {
  /** Without it, the draft of any session. */
  readonly sessionKey = input<string>();
  protected readonly view = creatorReview;
  protected readonly flow = createTemplateCreatorSidebarReview({
    context: inject(APPLICATION_CONTEXT),
    sessionKey: () => this.sessionKey(),
  });
}

/**
 * The draft that a tool call names. For the plugin view of `pluginId: "openclaw"`,
 * `viewId: "template-review"`, `version: 1` and `toolName: "screen"`. A call for another session or
 * agent, or in another format, shows an error and reads nothing.
 */
@Component({
  selector: "app-template-creator-inline-review",
  imports: [ChatImportBoundary, InlineAlert],
  template: `
    @let state = review();
    @switch (state.status) {
      @case ("invalid") {
        <app-inline-alert tone="danger">{{ state.message }}</app-inline-alert>
      }
      @case ("unavailable") {
        <app-inline-alert tone="warning">{{ state.message }}</app-inline-alert>
      }
      @case ("ready") {
        <app-chat-import-boundary inline [source]="view" [inputs]="{ flow: state.flow }" />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateCreatorInlineReview {
  readonly payload = input.required<unknown>();
  readonly sessionKey = input.required<string>();
  readonly agentId = input<string>();
  protected readonly view = creatorReview;
  protected readonly review = createTemplateCreatorInlineReview({
    context: inject(APPLICATION_CONTEXT),
    payload: () => this.payload(),
    sessionKey: () => this.sessionKey(),
    agentId: () => this.agentId(),
  });
}
