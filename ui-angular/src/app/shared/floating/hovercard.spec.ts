import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hovercard } from "./hovercard.directive";
import { focused, type Page, point, press, renderPage, wait } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Hovercard],
  template: `
    @if (present()) {
      <a
        id="ada"
        href="#ada"
        [appHovercard]="empty() ? null : card"
        appHovercardLabel="Ada"
        (appHovercardOpened)="log.push('opened')"
        (appHovercardClosed)="log.push('closed')"
        >Ada</a
      >
    }
    <a id="grace" href="#grace" [appHovercard]="card" appHovercardLabel="Grace">Grace</a>
    <button
      id="click"
      [appHovercard]="card"
      appHovercardLabel="Alan"
      [appHovercardOptions]="byClick"
    >
      Alan
    </button>
    <button id="after">After</button>
    <ng-template #card let-card>
      <p>{{ status() }}</p>
      <a class="profile" href="#profile">Profile</a>
      <button class="close" (click)="card.close()">Close</button>
    </ng-template>
  `,
})
class Host {
  readonly present = signal(true);
  readonly empty = signal(false);
  readonly status = signal("Loading");
  readonly byClick = { openOnClick: true };
  readonly log: string[] = [];
}

let page: Page<Host>;
beforeEach(async () => (page = await renderPage(Host)));
afterEach(async () => {
  TestBed.resetTestingModule();
  await wait(350);
});

const names = () =>
  [...document.querySelectorAll('.portaled-hovercard[data-open="true"]')].map((card) =>
    card.getAttribute("aria-label"),
  );
const tabTo = async (selector: string) => {
  press("Tab");
  page.get(selector).focus();
  await page.settle();
};

describe("Hovercard", () => {
  it("opens after the mouse rests on the trigger and closes after it left", async () => {
    point(page.get("#ada"), "pointerenter");
    await wait(100);
    expect(names()).toEqual([]);
    await wait(200);
    expect(names()).toEqual(["Ada"]);
    expect(page.get("#ada").getAttribute("aria-expanded")).toBe("true");
    page.host.status.set("Online");
    await page.settle();
    expect(page.get(".portaled-hovercard p").textContent).toBe("Online");
    point(page.get("#ada"), "pointerleave", { clientX: 900, clientY: 900 });
    await wait(500);
    expect(names()).toEqual([]);
    expect(document.querySelector(".portaled-hovercard")).toBeNull();
    expect(page.host.log).toEqual(["opened", "closed"]);
  });

  it("does not open when the mouse only passes, nor by touch, nor without content", async () => {
    point(page.get("#ada"), "pointerenter");
    await wait(50);
    point(page.get("#ada"), "pointerleave", { clientX: 900, clientY: 900 });
    await wait(300);
    point(page.get("#ada"), "pointerenter", { pointerType: "touch" });
    await wait(300);
    page.host.empty.set(true);
    await page.settle();
    point(page.get("#ada"), "pointerenter");
    await wait(300);
    expect(names()).toEqual([]);
  });

  it("opens for keyboard focus, lets Tab in and out, and closes behind it", async () => {
    await tabTo("#ada");
    expect(names()).toEqual(["Ada"]);
    expect(press("Tab")).toBe(true);
    expect(focused()?.className).toBe("profile");
    focused()?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    page.get(".portaled-hovercard .close").focus();
    press("Tab");
    await wait(300);
    expect(names()).toEqual([]);
    expect(focused()?.id).toBe("ada");
  });

  it("closes with Escape and from its content", async () => {
    await tabTo("#ada");
    expect(press("Escape")).toBe(true);
    await wait(150);
    expect(names()).toEqual([]);
    await tabTo("#grace");
    page.get(".portaled-hovercard .close").click();
    await wait(150);
    expect(names()).toEqual([]);
  });

  it("shows one card at a time", async () => {
    await tabTo("#ada");
    await tabTo("#grace");
    await wait(150);
    expect(names()).toEqual(["Grace"]);
    expect(page.get("#ada").getAttribute("aria-expanded")).not.toBe("true");
  });

  it("stays after a click until the next one or a press outside", async () => {
    const trigger = page.get("#click");
    trigger.click();
    point(trigger, "pointerleave", { clientX: 900, clientY: 900 });
    await wait(400);
    expect(names()).toEqual(["Alan"]);
    trigger.click();
    await wait(150);
    expect(names()).toEqual([]);
    trigger.click();
    point(page.get("#after"), "pointerdown");
    await wait(150);
    expect(names()).toEqual([]);
  });

  it("goes away with its trigger or its content", async () => {
    await tabTo("#ada");
    page.host.empty.set(true);
    await page.settle();
    await wait(150);
    expect(names()).toEqual([]);
    page.host.empty.set(false);
    await page.settle();
    page.get("#ada").blur();
    await tabTo("#ada");
    expect(names()).toEqual(["Ada"]);
    page.host.present.set(false);
    await page.settle();
    expect(document.querySelector(".portaled-hovercard")).toBeNull();
  });
});
