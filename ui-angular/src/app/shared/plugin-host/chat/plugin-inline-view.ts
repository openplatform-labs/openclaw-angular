import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import type { PluginInlineViewBlock } from "@openclaw-src/shared/plugin-inline-view.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { injectPresented } from "../../../chat/tools/cards/presented";
import { createIntersectionObserver, createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { lazyComponent } from "../../content-views/lazy-component";
import { PluginUiDisabled } from "../manager/plugin-ui-disabled";
import { injectPlugins } from "../plugins-signal";
import { type PluginDefaultMount, PluginView } from "../view/plugin-view";

registerEnglishCatalog(registerPluginManagementEnglish);

const templateReview = lazyComponent(() =>
  import("../../../pages/templates/creator/views/creator-placements").then(
    (module) => module.TemplateCreatorInlineReview,
  ),
);

/**
 * The view of a plugin at the place of its tool call. It exists only near the screen, and keeps its
 * height when it goes, so that the messages below stay where they are.
 */
@Component({
  selector: "app-plugin-inline-view",
  imports: [ChatImportBoundary, PluginUiDisabled, PluginView, TranslatePipe],
  template: `
    @if (active()) {
      @let shown = block();
      @if (native()) {
        <app-chat-import-boundary
          inline
          [source]="templateReview"
          [inputs]="{ payload: shown.payload, sessionKey: sessionKey(), agentId: agentId() }"
        />
      } @else if (registered()) {
        <openclaw-plugin-view
          kind="inlineViews"
          [contributionKey]="key()"
          [mountDefaultView]="mountSummary()"
          [props]="viewProps()"
        />
      } @else {
        <div class="notice" role="status">
          <strong>{{ label() }}</strong>
          <p>{{ shown.summary }}</p>
          <p class="muted">
            {{ (loading() ? "pluginUi.inlineLoading" : "pluginUi.inlineUnavailable") | t }}
          </p>
          <app-plugin-ui-disabled [pluginId]="shown.pluginId" />
        </div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .notice {
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--card);
      overflow-wrap: anywhere;
    }

    strong {
      color: var(--text-strong);
    }

    p {
      margin: 4px 0 0;
    }

    .muted {
      color: var(--muted);
      font-size: var(--control-ui-text-sm, 0.8125rem);
    }
  `,
  host: {
    class: "chat-plugin-inline-view",
    role: "group",
    "[attr.aria-label]": "block().summary",
    "[attr.data-plugin-inline-view]": "block().toolCallId",
    "[style.min-height.px]": "active() ? null : height()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginInlineView {
  readonly block = input.required<PluginInlineViewBlock>();
  readonly sessionKey = input.required<string>();
  readonly agentId = input<string>();
  readonly presented = input<boolean>();

  protected readonly templateReview = templateReview;
  private readonly application = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly plugins = injectPlugins();
  private readonly contentPresented = injectPresented();
  private readonly near = signal(false);
  protected readonly height = signal(160);
  protected readonly active = computed(
    () => this.near() && this.presented() !== false && this.contentPresented(),
  );
  /** The review of a template is part of the application and needs no plugin. */
  protected readonly native = computed(() => {
    const { pluginId, viewId, version, toolName } = this.block();
    return (
      Boolean(this.application) &&
      pluginId === "openclaw" &&
      viewId === "template-review" &&
      version === 1 &&
      toolName === "screen"
    );
  });
  protected readonly key = computed(() => {
    const { pluginId, viewId, version } = this.block();
    return `${pluginId}/${viewId}@${version}`;
  });
  protected readonly loading = computed(
    () => this.plugins()?.isLoading(this.block().pluginId) === true,
  );
  protected readonly registered = computed(
    () =>
      !this.loading() &&
      this.plugins()
        ?.registrations("inlineViews")
        .some((entry) => entry.key === this.key()) === true,
  );
  protected readonly label = computed(
    () => this.plugins()?.inlineViewLabel(this.key()) ?? this.block().viewId,
  );
  protected readonly viewProps = computed(() => {
    const { payload, toolCallId, toolName } = this.block();
    return {
      payload,
      toolCallId,
      toolName,
      sessionKey: this.sessionKey(),
      agentId: this.agentId(),
    };
  });
  /** Stands beside the error of a view that failed. */
  protected readonly mountSummary = computed((): PluginDefaultMount => {
    const { summary } = this.block();
    return (target) => {
      const text = target.appendChild(document.createTextNode(summary));
      return () => text.remove();
    };
  });

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    const elements = [nativeElement];
    createIntersectionObserver(
      () => elements,
      (entries) => this.near.set(entries.at(-1)?.isIntersecting === true),
      { rootMargin: "400px 0px" },
    );
    createResizeObserver(
      () => elements,
      ([entry]) => {
        if (this.active() && entry && entry.contentRect.height > 0) {
          this.height.set(entry.contentRect.height);
        }
      },
    );
  }
}
