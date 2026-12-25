import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import {
  ActivityEntriesTemplate,
  ActivityGroupContent,
  type ActivityEntriesContext,
} from "../../tools/cards/activity-group-content";
import type { ChatMessageGroupOptions } from "../../tools/rich-cards/message-views";
import { neutralGroupOptions } from "./group-options";
import { PreparedMessage } from "./prepared-message";
import { useMessageStyles } from "./message-styles";

/** What an agent did between two messages, with the messages that belong to it. */
@Component({
  selector: "app-activity-group",
  imports: [ActivityEntriesTemplate, ActivityGroupContent, PreparedMessage],
  template: `
    <app-activity-group-content
      [groups]="groups()"
      [options]="neutral()"
      [presentation]="presentation()"
      [renderEntries]="entries"
    />
    <ng-template #entries appActivityEntries let-overrides="overrides" let-groups="groups">
      @for (group of groups; track group.key) {
        @for (item of group.messages; track item.key; let index = $index) {
          <app-prepared-message
            [group]="group"
            [item]="item"
            [index]="index"
            [options]="optionsWith(overrides)"
          />
        }
      }
    </ng-template>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityGroup {
  readonly groups = input.required<readonly MessageGroup[]>();
  readonly options = input.required<ChatMessageGroupOptions>();
  readonly presentation = input.required<"standalone" | "continuation">();

  protected readonly neutral = computed(() => neutralGroupOptions(this.options()));
  /** The same options object for the same overrides, so that unchanged messages stay as they are. */
  private readonly withOverrides = computed(() => {
    const options = this.neutral();
    const cache = new WeakMap<ActivityEntriesContext["overrides"], typeof options>();
    return (toolCardOverrides: ActivityEntriesContext["overrides"]) => {
      const existing = cache.get(toolCardOverrides);
      if (existing) {
        return existing;
      }
      const next = { ...options, toolCardOverrides };
      cache.set(toolCardOverrides, next);
      return next;
    };
  });

  constructor() {
    useMessageStyles();
  }

  protected optionsWith(overrides: ActivityEntriesContext["overrides"]) {
    return this.withOverrides()(overrides);
  }
}
