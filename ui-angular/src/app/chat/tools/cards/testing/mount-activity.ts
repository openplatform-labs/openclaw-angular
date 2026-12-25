import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  type WritableSignal,
} from "@angular/core";
import type { MessageGroup, ToolCard } from "@ui/lib/chat/chat-types.ts";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import type {
  ActivityOperationProps,
  GroupedMessageOptions,
} from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { prepareGroupedMessage } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { MessageImages } from "../../../media/attachments/message-images";
import type { ToolRenderOptions } from "../tool-card-types";
import { ActivityEntriesTemplate, ActivityGroupContent } from "../activity-group-content";
import { BubbleToolCards } from "../bubble-tool-cards";
import { InlineToolCards } from "../inline-tool-cards";
import { ToolMessage } from "../tool-message";
import { mountIn } from "./mount-card";
import { flush } from "./settle";

type SidebarOptions = Pick<ToolRenderOptions, "onOpenSidebar" | "subagents">;

/** As much of a message bubble as the views of tools need around them. */
@Component({
  selector: "app-test-bubble",
  imports: [BubbleToolCards, InlineToolCards, MessageImages, NgTemplateOutlet, ToolMessage],
  template: `
    <ng-template #contents>
      @if (state().markdown; as markdown) {
        <div class="chat-text">{{ markdown }}</div>
      }
      @if (state().images.length > 0) {
        <app-message-images [images]="state().images" [options]="state().imageRenderOptions" />
      }
      <app-bubble-tool-cards [state]="state()" />
    </ng-template>
    @if (!state().empty) {
      <div [class]="state().bubbleClasses">
        @if (state().onlyToolCards) {
          <app-inline-tool-cards
            [cards]="state().toolCards"
            [options]="state().toolRenderOptions"
          />
        } @else if (state().isStandaloneToolMessage) {
          <app-tool-message [state]="state()" [options]="options()" [renderContents]="contents" />
        } @else {
          <ng-container [ngTemplateOutlet]="contents" />
        }
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestBubble {
  readonly message = input.required<unknown>();
  readonly messageKey = input.required<string>();
  readonly options = input.required<GroupedMessageOptions & SidebarOptions>();
  protected readonly state = computed(() =>
    prepareGroupedMessage(
      prepareChatMessageRender(this.message()),
      this.messageKey(),
      this.options(),
      this.options().onOpenSidebar,
    ),
  );
}

export type ActivityOptions = Partial<GroupedMessageOptions & SidebarOptions> & {
  readonly activityRunId?: string | null;
  readonly activityGroupKey?: string | null;
  readonly bubbleActivityGroupKey?: string;
};
type ActivityState = {
  readonly groups: readonly MessageGroup[];
  readonly options: ActivityOptions & GroupedMessageOptions;
  readonly presentation: "standalone" | "continuation";
};

@Component({
  selector: "app-test-activity",
  imports: [ActivityEntriesTemplate, ActivityGroupContent, TestBubble],
  template: `
    <app-activity-group-content
      [groups]="state().groups"
      [options]="state().options"
      [presentation]="state().presentation"
      [renderEntries]="entries"
    />
    <ng-template #entries appActivityEntries let-overrides="overrides" let-groups="groups">
      @for (group of groups; track group.key) {
        @for (entry of group.messages; track entry.key) {
          <app-test-bubble
            [message]="entry.message"
            [messageKey]="entry.key"
            [options]="bubbleOptions(overrides)"
          />
        }
      }
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ActivityHost {
  readonly state = signal<ActivityState>({
    groups: [],
    options: { isStreaming: false, showReasoning: false },
    presentation: "standalone",
  });

  protected bubbleOptions(
    toolCardOverrides: ReadonlyMap<ToolCard, ActivityOperationProps | null>,
  ): GroupedMessageOptions {
    return { ...this.state().options, toolCardOverrides };
  }
}

export function createActivityHarness(container: HTMLElement = document.createElement("div")) {
  let state: WritableSignal<ActivityState> | undefined;
  return {
    container,
    render(
      groups: readonly MessageGroup[],
      options: ActivityOptions,
      presentation: ActivityState["presentation"] = "standalone",
    ): void {
      state ??= mountIn(ActivityHost, {}, container).fixture.componentInstance.state;
      state.set({
        groups,
        options: { isStreaming: false, showReasoning: false, ...options },
        presentation,
      });
      flush();
    },
  };
}
