import {
  ChangeDetectionStrategy,
  Component,
  type Provider,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { MessageGroup as Group } from "@ui/lib/chat/chat-types.ts";
import { onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { mountIn } from "../../../tools/cards/testing/mount-card";
import { flush, settle } from "../../../tools/cards/testing/settle";
import type { ChatMessageGroupOptions } from "../../../tools/rich-cards/message-views";
import type {
  TranscriptStreamOptions,
  TranscriptStreamPart,
} from "../../../transcript/engine/transcript-props";
import { ActivityGroup } from "../activity-group";
import { provideMessageBubbleViews } from "../message-bubble-views";
import { MessageGroup } from "../message-group";
import { StreamGroup } from "../stream-group";
import { createMessageGroup } from "./message-fixtures";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

export type GroupOptions = ChatMessageGroupOptions;
export type Row =
  | { readonly kind: "group"; readonly group: Group; readonly options: GroupOptions }
  | {
      readonly kind: "activity";
      readonly groups: readonly Group[];
      readonly options: GroupOptions;
    }
  | {
      readonly kind: "stream";
      readonly parts: readonly TranscriptStreamPart[];
      readonly options: TranscriptStreamOptions;
    };

@Component({
  selector: "app-test-messages",
  imports: [ActivityGroup, MessageGroup, StreamGroup],
  template: `
    @for (row of rows(); track $index) {
      @switch (row.kind) {
        @case ("group") {
          <app-message-group [group]="row.group" [options]="row.options" />
        }
        @case ("activity") {
          <app-activity-group
            [groups]="row.groups"
            [options]="row.options"
            presentation="standalone"
          />
        }
        @case ("stream") {
          <app-stream-group [parts]="row.parts" [options]="row.options" />
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class MessagesHost {
  readonly rows = signal<readonly Row[]>([]);
}

export const groupRow = (group: Group, options: Partial<GroupOptions> = {}): Row => ({
  kind: "group",
  group,
  options: {
    showReasoning: true,
    showToolCalls: true,
    assistantName: "OpenClaw",
    assistantAvatar: null,
    ...options,
  },
});

export type MountedMessages = {
  readonly view: HTMLElement;
  /** Shows other rows in the same place. */
  show(...rows: readonly Row[]): void;
  /** Shows one message, always with the same keys. */
  message(message: unknown, role?: string, options?: Partial<GroupOptions>): void;
  one<T extends Element = HTMLElement>(selector: string): T | null;
  all<T extends Element = HTMLElement>(selector: string): T[];
  text(selector: string): string | undefined;
  settle(): Promise<void>;
  destroy(): void;
};

export function mountMessages(
  rows: readonly Row[] = [],
  providers: readonly Provider[] = [],
): MountedMessages {
  TestBed.configureTestingModule({ providers: [provideMessageBubbleViews(), ...providers] });
  const { container: view, fixture } = mountIn(MessagesHost);
  const state: WritableSignal<readonly Row[]> = fixture.componentInstance.rows;
  const show = (...next: readonly Row[]) => {
    state.set(next);
    flush();
  };
  if (rows.length > 0) {
    show(...rows);
  }
  return {
    view,
    show,
    message: (message, role = "assistant", options = {}) =>
      show(
        groupRow(
          createMessageGroup(message, role, {
            key: `${role}-group`,
            messages: [{ key: `${role}-message`, message }],
          }),
          options,
        ),
      ),
    one: (selector) => view.querySelector(selector),
    all: (selector) => [...view.querySelectorAll(selector)] as never,
    text: (selector) => view.querySelector(selector)?.textContent?.trim(),
    settle,
    destroy: () => fixture.destroy(),
  };
}

/** Opens the tooltip of a timestamp and gives what stands in it. */
export function openMeta(root: ParentNode, selector = ".msg-meta__summary"): HTMLElement | null {
  const button = root.querySelector<HTMLButtonElement>(selector);
  if (!button) {
    return null;
  }
  button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  button.click();
  flush();
  return document.querySelector<HTMLElement>(".msg-meta__details");
}

/** Records what is copied until the test ends. */
export function stubClipboard() {
  const writeText = vi.fn(async (_text: string) => undefined);
  const own = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  onTestFinished(() => {
    if (own) {
      Object.defineProperty(navigator, "clipboard", own);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
  return writeText;
}

/** Gives the page a window of this kind until the test ends. */
export function stubMedia(matches: (query: string) => boolean) {
  const lists = new Map<string, EventTarget & { matches: boolean; media: string }>();
  const original = window.matchMedia;
  const calls: string[] = [];
  const matchMedia = (query: string) => {
    calls.push(query);
    let list = lists.get(query);
    if (!list) {
      list = Object.assign(new EventTarget(), { matches: matches(query), media: query });
      lists.set(query, list);
    }
    return list as unknown as MediaQueryList;
  };
  Object.defineProperty(window, "matchMedia", { configurable: true, value: matchMedia });
  onTestFinished(() => {
    Object.defineProperty(window, "matchMedia", { configurable: true, value: original });
  });
  return {
    calls,
    list: (query: string) => lists.get(query),
    set(query: string, value: boolean) {
      const list = lists.get(query);
      if (list) {
        list.matches = value;
        list.dispatchEvent(new Event("change"));
      }
    },
  };
}
