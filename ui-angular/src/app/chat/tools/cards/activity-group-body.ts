import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { describeToolGroup } from "@ui/lib/chat/tool-call-grouping.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NativeMessageGroupOptions } from "@ui/pages/chat/components/chat-message-group-options.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { ActivityGroupState } from "./activity-group-model";
import { ChatActivityHeadline, type ActivityHeadlinePresentation } from "./activity-headline";
import { useToolCardStyles } from "./tool-card-styles";
import { ToolDisclosure } from "./tool-disclosure";
import { ToolReviewOutcome } from "./tool-outcome";

// For "Agent is working. View details", which the row of a bubble shares with the composer.
registerEnglishCatalog(registerChatComposerEnglish);

/** Tool calls that belong together: one row that opens to show each. */
@Component({
  selector: "app-activity-group-body",
  imports: [
    ChatActivityHeadline,
    IconDirective,
    NgTemplateOutlet,
    ToolDisclosure,
    ToolReviewOutcome,
  ],
  template: `
    @let group = state();
    @if (!exposed()) {
      <button
        class="chat-inline-disclosure chat-activity-group__summary"
        type="button"
        appToolDisclosure
        [attr.aria-expanded]="group.activityExpanded"
        [attr.aria-controls]="group.activityBodyId"
        [attr.aria-label]="workingLabel()"
        (click)="toggle()"
      >
        <app-chat-activity-headline
          [bubbleMode]="liveBubble() && !group.activityExpanded"
          [activity]="headline()"
          [summary]="group.groupSummaryLabel"
          [pluginToolIcons]="options().pluginToolIcons"
          [outcomes]="outcomes()"
        />&ngsp;<openclaw-chat-tool-review-outcome
          [outcome]="group.reviewOutcome"
          [reviewer]="group.approvalReviews[0]?.label"
        />
        <span class="chat-tool-row__chevron" aria-hidden="true"
          ><svg [appIcon]="chevron"></svg
        ></span>
      </button>
    }
    <div
      class="chat-activity-group__body"
      [attr.id]="exposed() ? null : group.activityBodyId"
      [hidden]="!exposed() && !group.activityExpanded"
    >
      @if (exposed() || group.activityExpanded) {
        <ng-container [ngTemplateOutlet]="entries()" [ngTemplateOutletContext]="entriesContext()" />
      }
    </div>
  `,
  host: {
    class: "chat-activity-group",
    "[hidden]": "presentation()?.pending() ?? false",
    "[class.chat-activity-group--step]": "soleStep()",
    "[class.chat-activity-group--nested]": "state().nestedOnly && !soleStep()",
    "[class.chat-activity-group--inline]": "inline()",
    "[class.chat-activity-group--bubble]": "compact()",
    "[class.chat-activity-group--working]": "liveBubble()",
    "[class.is-open]": "!soleStep() && state().activityExpanded",
    "[attr.data-explicitly-expanded]": 'explicitlyExpanded() ? "true" : null',
    "[attr.data-file-session-key]": "state().firstGroup.senderSession?.sessionKey",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityGroupBody {
  readonly state = input.required<ActivityGroupState>();
  readonly options = input.required<NativeMessageGroupOptions>();
  readonly entries = input.required<TemplateRef<unknown>>();
  readonly entriesContext = input<object | null>(null);
  /** Shows the calls without a row, because each says enough itself. */
  readonly inline = input(false);
  /** The group that the bubble at the end of the conversation is about. */
  readonly working = input(false);
  /** Only for the group that is still growing. */
  readonly presentation = input<ActivityHeadlinePresentation>();

  protected readonly chevron = iconFor("chevronRight");
  protected readonly compact = computed(() => Boolean(this.options().bubbleMode));
  protected readonly liveBubble = computed(() => this.compact() && this.working());
  protected readonly soleStep = computed(() => {
    const { soleStep, statusOnly } = this.state();
    return soleStep && (statusOnly || !this.compact());
  });
  protected readonly exposed = computed(() => this.soleStep() || this.inline());
  protected readonly headline = computed(() => {
    const presentation = this.presentation();
    return presentation ? presentation.selected() : this.state().headline;
  });
  protected readonly outcomes = computed(() => {
    const { visibleActivity, activityKeys } = this.state();
    return describeToolGroup(visibleActivity, { activityKeys }).outcomes.map(({ label }) => label);
  });
  protected readonly workingLabel = computed(() =>
    this.liveBubble() && !this.state().headline?.title ? t("chat.view.workingDetails") : null,
  );
  protected readonly explicitlyExpanded = computed(() => {
    const { activityExpanded, activityDisclosureId } = this.state();
    return (
      !this.exposed() &&
      activityExpanded &&
      Boolean(this.options().isToolMessageExplicitlyExpanded?.(activityDisclosureId))
    );
  });

  constructor() {
    useToolCardStyles();
  }

  protected toggle(): void {
    const { activityDisclosureId, activityExpanded } = this.state();
    this.options().onToggleToolMessageExpanded?.(activityDisclosureId, activityExpanded);
  }
}
