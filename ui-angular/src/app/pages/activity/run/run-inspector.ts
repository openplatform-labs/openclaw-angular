import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerActivityEnglish } from "@ui/i18n/locales/en-activity.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  RunInspectorSelector,
  RunInspectorState,
} from "@ui/pages/activity/run-inspector-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { injectRequestState } from "../feed/request-state";
import { RunIdentityFacts } from "./identity-facts";
import { RunDecisions, type ReadyRunState } from "./run-decisions";
import { RunMissingEvidence } from "./run-evidence";
import { coverageDescription, coverageLabel } from "./run-labels";
import { RunUnavailable } from "./run-unavailable";

registerEnglishCatalog(registerActivityEnglish);

export type RunInspectorRequest = {
  readonly kind: "executions" | "decisions" | "refresh";
  readonly completion: { readonly promise: Promise<void> };
};
type Panel = Exclude<RunInspectorState, { status: "ready" }>;

@Directive({ selector: "ng-template[appRunNotice]" })
class RunNoticeTemplate {
  static ngTemplateContextGuard(
    _directive: RunNoticeTemplate,
    context: unknown,
  ): context is { $implicit: Panel } {
    return true;
  }
}

/** On whose behalf a run was started, and what was decided about it. */
@Component({
  selector: "app-run-inspector",
  imports: [
    CdsButton,
    NgTemplateOutlet,
    RunDecisions,
    RunIdentityFacts,
    RunMissingEvidence,
    RunNoticeTemplate,
    RunUnavailable,
    TranslatePipe,
  ],
  templateUrl: "./run-inspector.html",
  styleUrl: "../styles/run-inspector.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    id: "activity-run-panel",
    class: "run-inspector",
    role: "region",
    "[attr.data-run-id]": "identity()?.runId",
    "[attr.data-execution-id]": "identity()?.executionId",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunInspector {
  readonly basePath = input.required<string>();
  readonly connected = input(true);
  readonly state = input.required<RunInspectorState>();
  readonly request = input<RunInspectorRequest>();
  readonly selector = input.required<RunInspectorSelector | null>();
  readonly selectorId = input.required<string | null>();
  readonly loadMoreDecisions = output<void>();
  readonly loadMoreExecutions = output<void>();
  readonly restart = output<void>();
  readonly retry = output<void>();

  protected readonly coverageLabel = coverageLabel;
  protected readonly coverageDescription = coverageDescription;
  protected readonly label = computed(() => t("activity.runInspector.mode"));

  private readonly read = injectRequestState(() => this.request()?.completion);
  private readonly pending = computed(() => this.read().status === "pending");

  /** What stands in the place of a result. */
  protected readonly panel = computed((): Panel | undefined => {
    const state = this.state();
    if (state.status === "ready") {
      return undefined;
    }
    return this.pending() ? { status: "loading" } : state;
  });
  protected readonly ready = computed((): ReadyRunState | undefined => {
    const state = this.state();
    if (state.status !== "ready") {
      return undefined;
    }
    const loading = this.pending() ? this.request()?.kind : undefined;
    const pageStatus = (
      kind: "executions" | "decisions",
      status: "loading" | "error" | undefined,
    ) => (loading === kind ? "loading" : status === "error" ? "error" : undefined);
    return {
      ...state,
      executionPageStatus: pageStatus("executions", state.executionPageStatus),
      decisionPageStatus: pageStatus("decisions", state.decisionPageStatus),
    };
  });
  protected readonly identity = computed(() => {
    const identity = this.ready()?.result.identity;
    return identity?.state === "present" ? identity.context : undefined;
  });
  protected readonly unavailable = computed(() => {
    const identity = this.ready()?.result.identity;
    return identity && identity.state !== "present" ? identity : undefined;
  });

  protected recover(recovery: "restart" | "retry"): void {
    if (recovery === "restart") {
      this.restart.emit();
    } else {
      this.retry.emit();
    }
  }
}
