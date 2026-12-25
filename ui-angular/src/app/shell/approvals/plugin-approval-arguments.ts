import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  validateApprovalGetResult,
  type ApprovalGetResult,
} from "@openclaw/gateway-protocol/approval-result-validators";
import { escapeApprovalReviewText } from "@openclaw-src/infra/exec-approval-text-sanitize.ts";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { registerApprovalsEnglish } from "@ui/i18n/locales/en-approvals.ts";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { Button } from "../../shared/ui/button";

registerEnglishCatalog(registerApprovalsEnglish);

const TRUNCATION_MARKER = "…[truncated]";

/** The arguments of a tool call, exactly as they are. Long ones are loaded when asked for. */
@Component({
  selector: "app-plugin-approval-arguments",
  imports: [Button, TranslatePipe],
  template: `
    @if (approval().pluginDetail; as detail) {
      <pre
        #text
        class="exec-approval-command mono"
        data-approval-arguments
        dir="ltr"
        tabindex="0"
        [textContent]="full() ?? detail"
      ></pre>
      @if (truncated() && full() === null) {
        <button
          appButton
          type="button"
          class="exec-approval-show-all"
          data-approval-arguments-show-all
          kind="ghost"
          [busy]="loading() === approval().id"
          (click)="showAll()"
        >
          {{ "execApproval.showAllArguments" | t }}
        </button>
      }
      @if (failed() === approval().id) {
        <div class="exec-approval-error" role="alert">
          {{ "execApproval.showAllArgumentsFailed" | t }}
        </div>
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginApprovalArguments {
  readonly approval = input.required<ExecApprovalRequest>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly text = viewChild<ElementRef<HTMLElement>>("text");
  private readonly loaded = signal<{ id: string; text: string } | null>(null);
  protected readonly loading = signal<string | null>(null);
  protected readonly failed = signal<string | null>(null);

  protected readonly full = computed(() => {
    const loaded = this.loaded();
    return loaded?.id === this.approval().id ? loaded.text : null;
  });
  protected readonly truncated = computed(() => {
    const { pluginHasReviewEvidence, pluginDetail } = this.approval();
    return pluginHasReviewEvidence === true && pluginDetail?.endsWith(TRUNCATION_MARKER) === true;
  });

  protected async showAll(): Promise<void> {
    const { id } = untracked(this.approval);
    const { client } = this.context.gateway.snapshot;
    this.failed.set(null);
    if (!client) {
      this.failed.set(id);
      return;
    }
    this.loading.set(id);
    try {
      const result = await client.request<ApprovalGetResult>("approval.get", {
        id,
        includeReviewEvidence: true,
      });
      if (
        validateApprovalGetResult(result) &&
        result.approval.id === id &&
        typeof result.reviewEvidence === "string"
      ) {
        this.show(id, escapeApprovalReviewText(result.reviewEvidence));
      } else {
        this.failed.set(id);
      }
    } catch {
      this.failed.set(id);
    } finally {
      this.loading.update((loading) => (loading === id ? null : loading));
    }
  }

  private show(id: string, text: string): void {
    const element = untracked(this.text)?.nativeElement;
    // The button goes away, and with it the focus.
    const focused = element?.nextElementSibling === element?.ownerDocument.activeElement;
    this.loaded.set({ id, text });
    if (element && focused && untracked(this.approval).id === id) {
      afterNextRender(
        () => {
          if (element.isConnected) {
            focusProgrammatically(element);
          }
        },
        { injector: this.injector },
      );
    }
  }
}
