import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import { prepareGroupedMessage } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { expect, it, vi } from "vitest";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { AssistantViews } from "./bubble-tool-cards";
import { TOOL_CARD_NEIGHBOURS, type ToolCardNeighbours } from "./neighbour-views";
import { createAssistantMessage } from "./testing/message-fixtures";
import { mountIn, mountTool, query, textOf } from "./testing/mount-card";
import { settle } from "./testing/settle";

@Component({
  template: `<p class="permission">{{ request().nodeName }}: {{ request().command }}</p>
    <button type="button" (click)="onRetry()?.('Try again')">Retry</button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Permission {
  readonly request = input.required<{ nodeName: string; command: string }>();
  readonly onRetry = input<(message: string) => void>();
}

@Component({
  template: `<p class="preview">{{ preview().title }} on {{ surface() }}</p>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Preview {
  readonly preview = input.required<{ title: string }>();
  readonly surface = input.required<string>();
  readonly options = input.required<unknown>();
}

const provide = (neighbours: ToolCardNeighbours) =>
  TestBed.configureTestingModule({
    providers: [{ provide: TOOL_CARD_NEIGHBOURS, useValue: neighbours }],
  });

const missing = {
  completed: true,
  isError: true,
  outputText: "Permission missing",
  details: {
    permissionMissing: {
      nodeId: "example-mac",
      nodeName: "Example Mac",
      command: "screen.capture",
      capabilities: ["screenRecording"],
      state: "denied",
    },
  },
};

it("shows a missing permission in the view that owns it", async () => {
  provide({ permissionCard: lazyComponent(async () => Permission) });
  const onPermissionRetry = vi.fn();
  const container = await mountTool("exec", missing, { onPermissionRetry });
  expect(textOf(container, ".permission")).toBe("Example Mac: screen.capture");
  expect(query(container, ".chat-tool-msg-summary")).toBeNull();
  query(container, "button")?.click();
  expect(onPermissionRetry).toHaveBeenCalledWith("Try again");
});

it("shows a missing permission as an ordinary row without that view", async () => {
  const container = await mountTool("exec", missing, {});
  expect(query(container, ".chat-tool-msg-summary")).not.toBeNull();
  expect(container.textContent).toContain("Permission missing");
});

const widget = createAssistantMessage([
  { type: "text", text: '[embed ref="cv_tictactoe" title="Tic-Tac-Toe" /]' },
]);
const views = () => {
  const options = { isStreaming: false, showReasoning: false };
  const state = prepareGroupedMessage(prepareChatMessageRender(widget), "widget", options);
  return mountIn(AssistantViews, { state: () => state, options: () => options }).container;
};

it("shows the widget of a message in the view that owns it", async () => {
  provide({ toolPreview: lazyComponent(async () => Preview) });
  const container = views();
  await settle();
  expect(textOf(container, ".chat-tool-card__widget-host .preview")).toBe(
    "Tic-Tac-Toe on chat_message",
  );
});

it("shows where a widget is without that view", async () => {
  const container = views();
  await settle();
  expect(textOf(container, ".chat-tool-card__widget-host")).toContain("Tic-Tac-Toe");
  expect(textOf(container, ".chat-tool-card__widget-host")).toContain("cv_tictactoe");
});
