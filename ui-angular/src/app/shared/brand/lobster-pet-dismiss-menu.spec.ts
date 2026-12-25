import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LobsterPetDismissMenu } from "./lobster-pet-dismiss-menu";
import { prepareJsdomForBrand } from "./testing/browser";

prepareJsdomForBrand();

// Choosing, a refused close and the return of the focus are cases of lobster-pet.test.ts.
describe("openclaw-lobster-pet-dismiss-menu", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = "";
  });

  async function open() {
    const editor = document.createElement("textarea");
    document.body.append(editor);
    editor.focus();
    const fixture = TestBed.createComponent(LobsterPetDismissMenu);
    fixture.componentRef.setInput("position", { x: 40, y: 60 });
    const closed = vi.fn();
    const dismissed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.componentInstance.dismissed.subscribe(dismissed);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    TestBed.tick();
    const focused = () => (document.activeElement as HTMLElement).dataset["value"];
    await vi.waitFor(() => expect(focused()).toBe("dismiss"));
    const press = (key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      document.activeElement!.dispatchEvent(event);
      return event;
    };
    return { fixture, host, editor, closed, dismissed, focused, press };
  }

  it("opens at the pointer with the focus on its first row", async () => {
    const { host } = await open();
    const place = host.querySelector<HTMLElement>(".lobster-pet-dismiss-menu__position")!.style;
    expect(place.getPropertyValue("--lobster-pet-menu-x")).toBe("40px");
    expect(place.getPropertyValue("--lobster-pet-menu-y")).toBe("60px");
    const menu = host.querySelector('[role="menu"]')!;
    expect(menu.matches(":popover-open")).toBe(true);
    expect(menu.getAttribute("aria-label")).toBe("Lobster visits");
  });

  it("moves with the keys of a menu", async () => {
    const { focused, press } = await open();
    const after = (key: string) => {
      expect(press(key).defaultPrevented).toBe(true);
      return focused();
    };
    expect(after("ArrowDown")).toBe("dismiss-permanently");
    expect(after("ArrowDown")).toBe("dismiss");
    expect(after("ArrowUp")).toBe("dismiss-permanently");
    expect(after("Home")).toBe("dismiss");
    expect(after("End")).toBe("dismiss-permanently");
    expect(after("d")).toBe("dismiss");
    expect(press("x").defaultPrevented).toBe(false);
    expect(focused()).toBe("dismiss");
  });

  it.each(["Escape", "Tab"])("closes with %s and gives the focus back", async (key) => {
    const { closed, dismissed, editor, press } = await open();
    press(key);
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    expect(dismissed).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(editor);
  });

  it("leaves nothing behind when it is removed while it is open", async () => {
    const { closed, fixture, host, press } = await open();
    const menu = host.querySelector('[role="menu"]')!;
    fixture.destroy();
    expect(press("Escape").defaultPrevented).toBe(false);
    expect(closed).not.toHaveBeenCalled();
    expect(menu.matches(":popover-open")).toBe(false);
  });
});
