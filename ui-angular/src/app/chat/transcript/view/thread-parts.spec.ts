import {
  ChangeDetectionStrategy,
  Component,
  signal,
  type TemplateRef,
  viewChild,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptHeaderView } from "../engine/transcript-props";
import { ChatConversationHistoryError } from "./chat-conversation-history-error";
import { ChatScrollToLatest } from "./chat-scroll-to-latest";
import { TranscriptHeader } from "./transcript-header";

afterEach(() => document.body.replaceChildren());

@Component({
  selector: "app-test-header",
  imports: [TranscriptHeader],
  template: `
    <app-transcript-header [view]="view()" />
    <ng-template #saved><p class="saved">Saved inputs</p></ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestHeader {
  readonly view = signal<TranscriptHeaderView>({});
  readonly saved = viewChild.required<TemplateRef<unknown>>("saved");
}

describe("the header above the first message", () => {
  const mount = () => {
    const fixture = TestBed.createComponent(TestHeader);
    fixture.autoDetectChanges();
    const root: HTMLElement = fixture.nativeElement;
    return {
      root,
      header: fixture.componentInstance,
      show: (view: TranscriptHeaderView) => {
        fixture.componentInstance.view.set(view);
        TestBed.tick();
      },
    };
  };

  it("shows the saved inputs only when there is no way to older messages", () => {
    const { root, header, show } = mount();
    const supplement = { content: header.saved(), height: 30 };
    show({ supplement });
    expect(root.querySelector(".saved")?.textContent).toBe("Saved inputs");
    show({
      supplement,
      history: { loading: false, blocked: false, error: null, showEarlier: vi.fn() },
    });
    expect(root.querySelector(".saved")).toBeNull();
    expect(root.querySelector(".chat-history-boundary__action")).not.toBeNull();
  });

  it("opens and closes the messages of the parent of a side chat", () => {
    const { root, show } = mount();
    const toggle = vi.fn();
    show({ context: { expanded: false, toggle } });
    const button = root.querySelector<HTMLButtonElement>("button")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    const closed = button.textContent;
    button.click();
    expect(toggle).toHaveBeenCalledOnce();
    show({ context: { expanded: true, toggle } });
    expect(root.querySelector("button")).toBe(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.textContent).not.toBe(closed);
  });
});

describe("a history that could not be read", () => {
  it("says why and gives its button to the owner", () => {
    const fixture = TestBed.createComponent(ChatConversationHistoryError);
    const release = vi.fn();
    const bindRetry = vi.fn(() => release);
    const retry = vi.fn();
    fixture.componentInstance.retry.subscribe(retry);
    fixture.componentRef.setInput("bindRetry", bindRetry);
    fixture.componentRef.setInput("message", "The gateway is closed");
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const button = root.querySelector("button")!;
    expect(bindRetry).toHaveBeenCalledExactlyOnceWith(button);
    expect(root.querySelector("p")?.textContent).toBe("The gateway is closed");
    button.click();
    expect(retry).toHaveBeenCalledExactlyOnceWith(button);
    fixture.destroy();
    expect(release).toHaveBeenCalledOnce();
  });

  it("has a text when the gateway gave no reason", () => {
    const fixture = TestBed.createComponent(ChatConversationHistoryError);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector("p")?.textContent?.trim()).toBeTruthy();
    expect(root.querySelector("[title]")).toBeNull();
  });
});

it("registers the button to the newest message with its owner", () => {
  const fixture = TestBed.createComponent(ChatScrollToLatest);
  const release = vi.fn();
  const bindButton = vi.fn(() => release);
  fixture.componentRef.setInput("bindButton", bindButton);
  fixture.componentRef.setInput("visible", true);
  fixture.componentRef.setInput("label", "To the end");
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  const button = root.querySelector("button")!;
  expect(bindButton).toHaveBeenCalledExactlyOnceWith(button);
  expect(button.getAttribute("aria-label")).toBe("To the end");
  fixture.destroy();
  expect(release).toHaveBeenCalledOnce();
});
