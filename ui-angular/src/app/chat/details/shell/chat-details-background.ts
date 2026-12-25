import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  signal,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerProcessesEnglish } from "@ui/i18n/locales/en-processes.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  DETAILS_SUBAGENT_ACTIVITY_PREVIEW_ROWS,
  detailsSubagentCollection,
  projectDetailsSubagents,
} from "@ui/pages/chat/chat-details-snapshot.ts";
import { hasLoadedDetailsSubagents } from "@ui/pages/chat/chat-spawned-subagent.ts";
import {
  type ChatSubagentActivity as ActivityRow,
  listSubagents,
} from "@ui/pages/chat/chat-subagent-wait.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { ProcessesPanelData } from "@ui/pages/chat/processes-panel-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ChatSubagentActivity } from "../../tools/rich-cards/sessions/chat-subagent-activity";
import { ChatDetailsProcessRow } from "../agents-processes/chat-details-process-row";
import { ChatDetailsSubagents } from "../agents-processes/chat-details-subagents";
import {
  createProcessesPresentation,
  runningProcesses,
} from "../agents-processes/chat-processes-presentation";
import { useDetailsProcessesStyles } from "../agents-processes/process-styles";
import { useSummaryAutomationsStyles } from "../environment/environment-styles";
import { ReportDesktopDetailsContent } from "./chat-details-content-presence";
import { ChatDetailsDesktopSection, DetailsSectionContent } from "./chat-details-desktop-section";
import { createDetailsDesktopReveal } from "./details-section-reveal";
import { writeDetailsSnapshot } from "./details-snapshot";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);
registerEnglishCatalog(registerProcessesEnglish);

type State = "running" | "queued" | "failed" | "stopped" | "done";

const SEGMENTS: readonly State[] = ["done", "failed", "stopped", "running", "queued"];
const SUMMARY: readonly State[] = ["running", "queued", "done", "failed", "stopped"];
const ORDER: Record<State, number> = { running: 0, queued: 1, failed: 2, stopped: 3, done: 4 };

const subagentState = (row: Pick<ActivityRow, "status">): State =>
  row.status === "waiting" ? "running" : row.status;

/** A group of the desktop details with a tally in its heading. */
@Component({
  selector: "app-chat-details-background-group",
  imports: [ReportDesktopDetailsContent],
  template: `
    <details #disclosure class="chat-details__group" data-details-group="subagents">
      <summary
        appReportDesktopDetailsContent
        class="chat-details__caption chat-details__caption--tally"
        [attr.aria-expanded]="expanded()"
        (click)="toggle($event)"
      >
        <ng-content select="[caption]" />
      </summary>
      <div
        #body
        class="chat-details-desktop-section__body"
        [attr.inert]="!expanded() || !presented() ? '' : null"
        [attr.aria-hidden]="!expanded()"
        (focusin)="reveal.finishOnFocus()"
      >
        <div #content><ng-content /></div>
      </div>
    </details>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ChatDetailsBackgroundGroup {
  readonly expanded = input.required<boolean>();
  readonly presented = input.required<boolean>();
  readonly expandedChange = output<boolean>();

  private readonly disclosure = viewChild.required<ElementRef<HTMLDetailsElement>>("disclosure");
  private readonly body = viewChild.required<ElementRef<HTMLElement>>("body");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  protected readonly reveal = createDetailsDesktopReveal(
    () => ({
      expanded: this.expanded(),
      presented: this.presented(),
      animateContentResize: false,
    }),
    {
      disclosure: () => this.disclosure().nativeElement,
      body: () => this.body().nativeElement,
      content: () => this.content().nativeElement,
    },
  );

  protected toggle(event: MouseEvent): void {
    event.preventDefault();
    if (this.presented()) {
      this.reveal.prepareClick(event);
      this.expandedChange.emit(!this.expanded());
    }
  }
}

/** The subagents of the session in its details and, outside of the desktop, its processes. */
@Component({
  selector: "app-chat-details-background",
  imports: [
    ChatDetailsBackgroundGroup,
    ChatDetailsDesktopSection,
    DetailsSectionContent,
    ChatDetailsProcessRow,
    ChatDetailsSubagents,
    ChatSubagentActivity,
    IconDirective,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./chat-details-background.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsBackground {
  readonly details = input.required<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  /** Reads the data, which changes in place: the signal of its owner. */
  readonly processes = input.required<() => ProcessesPanelData | undefined>();
  readonly showProcesses = input(true);
  readonly desktopSubagents = input<{
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    workingLabel: string;
  }>();

  protected readonly icons = iconData;
  protected readonly previewRows = DETAILS_SUBAGENT_ACTIVITY_PREVIEW_ROWS;
  protected readonly allShown = signal(false);
  private readonly activityReady = computed(() =>
    Boolean(
      hasLoadedDetailsSubagents(this.details()) || this.details().subagentSessionsUnavailable,
    ),
  );
  protected readonly roster = computed(() =>
    listSubagents(this.details()).filter((row) => row.listed),
  );
  protected readonly subagents = computed(() =>
    this.roster().toSorted((a, b) => ORDER[subagentState(a)] - ORDER[subagentState(b)]),
  );
  private readonly liveSummary = computed(() =>
    this.desktopSubagents() && this.activityReady()
      ? projectDetailsSubagents(this.roster())
      : undefined,
  );
  /** Of the last visit, until this one knows its own. */
  protected readonly summary = computed(() => {
    const cached = this.desktopSubagents() ? this.details().cachedDetails?.subagents : undefined;
    return this.liveSummary() ?? (cached && detailsSubagentCollection(cached));
  });
  protected readonly cachedActivity = computed(() =>
    !this.activityReady() && this.desktopSubagents() ? this.summary()?.rows : undefined,
  );
  protected readonly total = computed(() => this.summary()?.total ?? this.subagents().length);
  protected readonly shown = computed(() => this.subagents().length > 0 || this.total() > 0);
  protected readonly hidden = computed(() => this.total() - this.previewRows);
  private readonly tally = computed(() => {
    const counts: Record<State, number> = { running: 0, queued: 0, failed: 0, stopped: 0, done: 0 };
    if (this.cachedActivity()) {
      for (const entry of this.summary()?.counts ?? []) {
        counts[subagentState(entry)] += entry.count;
      }
    } else {
      for (const row of this.subagents()) {
        counts[subagentState(row)] += 1;
      }
    }
    return counts;
  });
  protected readonly segments = computed(() =>
    SEGMENTS.map((state) => ({ state, count: this.tally()[state] })).filter(
      ({ count }) => count > 0,
    ),
  );
  protected readonly tallySummary = computed(() =>
    SUMMARY.filter((state) => this.tally()[state] > 0)
      .map((state) =>
        t(`chat.sessionDetails.tally.${state}`, { count: String(this.tally()[state]) }),
      )
      .join(" · "),
  );

  protected readonly processPresentation = createProcessesPresentation(
    () => this.processes()(),
    true,
  );
  protected readonly processRows = computed(() =>
    runningProcesses(this.processes()()?.snapshot.rows ?? []),
  );
  protected readonly processError = computed(() => {
    const snapshot = this.processes()()?.snapshot;
    return snapshot && snapshot.errorKind !== "read" ? snapshot.error : null;
  });

  constructor() {
    useSummaryAutomationsStyles();
    useDetailsProcessesStyles();
    writeDetailsSnapshot(
      () => this.details().onDetailsSnapshot,
      () => {
        const subagents = this.liveSummary();
        return subagents && { subagents };
      },
    );
  }

  /** The rows of the last visit are only a picture: they may be gone. */
  protected openSubagent(key: string): void {
    if (this.presented() && this.activityReady()) {
      this.details().onOpenSubagent?.(key);
    }
  }

  protected openCollection(): void {
    if (this.presented() && this.activityReady()) {
      this.details().onOpenSubagents?.();
    }
  }

  protected openSubagents(): void {
    if (this.presented() && !this.cachedActivity()) {
      this.details().onOpenSubagents?.();
    }
  }

  protected openProcesses(instanceId?: string): void {
    if (this.presented()) {
      this.details().onOpenProcesses?.(instanceId);
    }
  }

  protected retryProcesses(): void {
    void this.processes()()?.refresh();
  }
}
