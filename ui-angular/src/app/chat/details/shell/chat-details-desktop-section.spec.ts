import { ChangeDetectionStrategy, Component, input, linkedSignal } from "@angular/core";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { ChatDetailsDesktopSection, DetailsSectionContent } from "./chat-details-desktop-section";

/**
 * Port of ui/src/pages/chat/components/chat-details-desktop-section.browser.test.tsx. The heights
 * between closed and open need a browser: jsdom has no layout.
 */
@Component({
  imports: [ChatDetailsDesktopSection, DetailsSectionContent],
  template: `
    <details
      appChatDetailsDesktopSection
      section="outputs"
      title="Outputs"
      [expanded]="expanded()"
      [presented]="presented()"
      (expandedChange)="expanded.set($event)"
    >
      <button type="button" class="action">Sort</button>
      <ng-template appDetailsContent>
        <button type="button" class="artifact">Open artifact</button>
      </ng-template>
    </details>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  readonly initiallyExpanded = input.required<boolean>();
  readonly presented = input(true);
  protected readonly expanded = linkedSignal(() => this.initiallyExpanded());
}

type Motion = { onfinish: (() => void) | null; cancel: () => void };
let motions: Motion[];

beforeEach(() => {
  motions = [];
  const native = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: () => {
      const motion: Motion = { onfinish: null, cancel: vi.fn() };
      motions.push(motion);
      return motion;
    },
  });
  onTestFinished(() => {
    if (native) {
      Object.defineProperty(Element.prototype, "animate", native);
    } else {
      Reflect.deleteProperty(Element.prototype, "animate");
    }
  });
});

function mount(initiallyExpanded: boolean) {
  const view = mountView(Page, { initiallyExpanded, presented: true });
  const disclosure = view.host.querySelector("details")!;
  const summary = view.host.querySelector("summary")!;
  return {
    ...view,
    disclosure,
    summary,
    artifact: () => view.host.querySelector<HTMLButtonElement>(".artifact"),
    /** The keyboard clicks without a pointer. */
    toggle(pointer: boolean) {
      summary.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true, detail: pointer ? 1 : 0 }),
      );
      flush();
    },
  };
}

it("constructs closed content on first keyboard reveal and retains it across later reveals", () => {
  const { artifact, disclosure, summary, toggle } = mount(false);
  expect(disclosure.open).toBe(false);
  expect(artifact()).toBeNull();
  summary.focus();
  toggle(false);
  const first = artifact();
  expect(disclosure.open).toBe(true);
  expect(first?.closest("[inert]")).toBeNull();
  expect(motions).toHaveLength(0);
  toggle(false);
  expect(disclosure.open).toBe(false);
  expect(document.activeElement).toBe(summary);
  expect(artifact()).toBe(first);
  toggle(false);
  expect(artifact()).toBe(first);
  expect(disclosure.open).toBe(true);
  expect(motions).toHaveLength(0);
});

it("reverses a pointer collapse and settles when parked", () => {
  const { artifact, disclosure, set, summary, toggle } = mount(true);
  const body = disclosure.querySelector<HTMLElement>(".chat-details-desktop-section__body")!;
  expect(disclosure.open).toBe(true);
  toggle(true);
  expect(motions).toHaveLength(1);
  expect(summary.getAttribute("aria-expanded")).toBe("false");
  expect(artifact()?.closest("[inert]")).toBe(body);
  expect(disclosure.open, "stays open while it closes").toBe(true);
  toggle(true);
  expect(motions).toHaveLength(2);
  expect(motions[0]!.cancel).toHaveBeenCalled();
  motions[1]!.onfinish?.();
  expect(disclosure.open).toBe(true);
  expect(body.style.height).toBe("0px");
  expect(artifact()?.closest("[inert]")).toBeNull();
  toggle(true);
  set({ presented: false });
  expect(motions[2]!.cancel).toHaveBeenCalled();
  expect(disclosure.open).toBe(false);
  expect(body.style.height).toBe("");
});

it("keeps the content of a hidden section out of reach, and does not open it", () => {
  const { artifact, set, summary, toggle } = mount(true);
  set({ presented: false });
  expect(artifact()?.closest("[inert]")).not.toBeNull();
  toggle(false);
  expect(summary.getAttribute("aria-expanded")).toBe("true");
});
