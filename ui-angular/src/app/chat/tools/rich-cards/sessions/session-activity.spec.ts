import {
  ChangeDetectionStrategy,
  Component,
  input,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { expect, it, vi } from "vitest";
import { flush } from "../../cards/testing/settle";
import type { ChatMessageGroupOptions } from "../message-views";
import { provideTestMessageViews } from "../testing/message-views";
import { mountView } from "../testing/mount-view";
import { messageGroup } from "../testing/run-frames";
import {
  ChatSessionActivity,
  type SessionActivityActionsContext,
  type SessionActivityEntryContext,
} from "./session-activity";

@Component({
  selector: "app-test-activity",
  imports: [ChatSessionActivity],
  template: `
    <ng-template #content let-item>
      <p class="entry">{{ $any(item.message).content }}</p>
    </ng-template>
    <ng-template #actions let-item let-owner="owner">
      <button type="button" [attr.data-owner]="owner.dataset['messageActionsFor']">Reply</button>
    </ng-template>
    <app-chat-session-activity
      [group]="group()"
      [options]="options()"
      [content]="content"
      [actions]="actions"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Activity {
  readonly group = input.required<MessageGroup>();
  readonly options = input.required<ChatMessageGroupOptions>();
  readonly contentRef = viewChild<TemplateRef<SessionActivityEntryContext>>("content");
  readonly actionsRef = viewChild<TemplateRef<SessionActivityActionsContext>>("actions");
}

const senderSession = {
  sessionKey: "agent:main:dashboard:icon-work",
  agentId: "research",
  label: "Visualize tool icons",
};
const updates = (kind: string, count = 1): MessageGroup => {
  const groups = Array.from({ length: count }, (_, index) =>
    messageGroup("update-" + index, {
      timestamp: 1_000 + index * 120_000,
      provenance: { kind, sourceTool: "sessions_send", sourceSessionKey: senderSession.sessionKey },
    }),
  );
  return { ...groups[0]!, messages: groups.flatMap((group) => group.messages), senderSession };
};
const mount = (group: MessageGroup, options: Partial<ChatMessageGroupOptions>) =>
  mountView(
    Activity,
    { group, options: { showReasoning: false, ...options } },
    { providers: [provideTestMessageViews()] },
  );
const entries = (host: HTMLElement) =>
  [...host.querySelectorAll(".entry")].map((entry) => entry.textContent);

it("shows the messages of another session with its avatar, their times and actions", () => {
  const { host } = mount(updates("inter_session", 2), { agentId: "main" });
  expect(host.querySelector("details")).toBeNull();
  expect(host.querySelector(".chat-group--inter-session")?.getAttribute("data-file-session-key")).toBe(
    senderSession.sessionKey,
  );
  expect(host.querySelector(".chat-avatar")?.getAttribute("data-agent")).toBe("research");
  expect(host.querySelector(".chat-reply-attribution")?.getAttribute("data-source-only")).toBe(
    "true",
  );
  expect(entries(host)).toEqual(["Text of update-0", "Text of update-1"]);
  expect(
    [...host.querySelectorAll(".chat-session-activity__meta time")].map((time) =>
      time.getAttribute("datetime"),
    ),
  ).toEqual(["1970-01-01T00:00:01.000Z", "1970-01-01T00:02:01.000Z"]);
  expect(
    [...host.querySelectorAll("[data-owner]")].map((action) => action.getAttribute("data-owner")),
  ).toEqual(["update-0", "update-1"]);
});

it("keeps the updates of an automation behind one line until somebody opens it", () => {
  const onToggleToolMessageExpanded = vi.fn();
  const group = updates("internal_system", 3);
  const closed = { isToolMessageExpanded: () => false, onToggleToolMessageExpanded };
  const { host, set } = mount(group, closed);
  const details = host.querySelector("details")!;
  expect(details.open).toBe(false);
  expect(details.querySelector("summary")?.textContent).toContain("3 updates from");
  expect(entries(host)).toEqual([]);

  details.open = true;
  details.dispatchEvent(new Event("toggle"));
  expect(onToggleToolMessageExpanded).toHaveBeenCalledExactlyOnceWith(
    "session-activity:" + group.key,
    false,
  );
  set({ options: { showReasoning: false, ...closed, isToolMessageExpanded: () => true } });
  expect(entries(host)).toHaveLength(3);
  details.dispatchEvent(new Event("toggle"));
  expect(onToggleToolMessageExpanded).toHaveBeenCalledOnce();
});

it("keeps a focused action while the same message is replaced", () => {
  const group = updates("internal_system");
  const { host, set } = mount(group, {
    isToolMessageExpanded: () => true,
    onToggleToolMessageExpanded: vi.fn(),
  });
  const action = host.querySelector<HTMLButtonElement>("[data-owner]")!;
  action.focus();
  set({
    group: {
      ...group,
      messages: group.messages.map((item) => ({
        ...item,
        message: { ...(item.message as object), content: "refreshed" },
      })),
    },
  });
  expect(entries(host)).toEqual(["refreshed"]);
  expect(host.querySelector("[data-owner]")).toBe(action);
  expect(document.activeElement).toBe(action);
});

it("always shows a hit of the search and lets only the link in its line work", () => {
  const { host } = mount(updates("internal_system"), {
    searchResult: true,
    isToolMessageExpanded: () => false,
    onToggleToolMessageExpanded: vi.fn(),
  });
  flush();
  expect(entries(host)).toHaveLength(1);
  const summary = host.querySelector("summary")!;
  expect(summary.tabIndex).toBe(-1);
  expect(summary.getAttribute("aria-disabled")).toBe("true");
  expect(host.querySelector(".chat-session-activity__chevron")).toBeNull();
  const click = (target: Element) => {
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(click(summary)).toBe(true);
  expect(click(summary.querySelector("a")!)).toBe(false);
});
