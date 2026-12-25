import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { SensitiveInput } from "./sensitive-input";

@Component({
  imports: [SensitiveInput],
  template: `
    <label for="secret">Secret</label>
    <app-sensitive-input
      inputId="secret"
      describedBy="help"
      [(value)]="value"
      [(revealed)]="revealed"
      [invalid]="invalid()"
      [disabled]="disabled()"
    />
  `,
})
class Host {
  readonly value = signal("secret");
  readonly revealed = signal(false);
  readonly invalid = signal(false);
  readonly disabled = signal(false);
  readonly field = viewChild.required(SensitiveInput);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement as HTMLElement);
  onTestFinished(() => fixture.destroy());
  TestBed.tick();
  const element = fixture.nativeElement as HTMLElement;
  const input = element.querySelector("input")!;
  return {
    host: fixture.componentInstance,
    input,
    toggle: element.querySelector("button")!,
    mask: () => element.querySelector<HTMLElement>(".mask > span"),
    type: (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      TestBed.tick();
    },
  };
}

describe("sensitive input", () => {
  it("hides the value behind one asterisk for each character", () => {
    const { host, input, mask, type } = mount();
    expect(input.type).toBe("password");
    expect(input.getAttribute("aria-describedby")).toBe("help");
    expect(mask()?.textContent).toBe("******");
    expect(mask()?.closest("[aria-hidden]")).not.toBeNull();
    type("longer-key");
    expect(host.value()).toBe("longer-key");
    expect(mask()?.textContent).toBe("**********");
    input.scrollLeft = 12;
    input.dispatchEvent(new Event("scroll"));
    TestBed.tick();
    expect(mask()?.style.transform).toBe("translateX(-12px)");
    type("👨‍👩‍👧‍👦x");
    expect(mask()?.textContent).toBe("**");
  });

  it("reveals the value in the same field", () => {
    const { host, input, mask, toggle } = mount();
    expect(toggle.getAttribute("aria-label")).toBe("Reveal value");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe("secret");
    toggle.click();
    TestBed.tick();
    expect(host.revealed()).toBe(true);
    expect(input.isConnected).toBe(true);
    expect(input.type).toBe("text");
    expect(input.value).toBe("secret");
    expect(mask()).toBeNull();
    expect(toggle.getAttribute("aria-label")).toBe("Hide value");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
  });

  it("can be cleared and restored", () => {
    const { host, input, mask, type } = mount();
    type("");
    expect(mask()?.textContent).toBe("");
    host.value.set("restored");
    TestBed.tick();
    expect([input.value, mask()?.textContent]).toEqual(["restored", "********"]);
  });

  it("reports invalid and disabled, and takes the focus", () => {
    const { host, input, toggle } = mount();
    host.field().focus();
    expect(document.activeElement).toBe(input);
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    host.invalid.set(true);
    host.disabled.set(true);
    TestBed.tick();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.disabled).toBe(true);
    expect(toggle.disabled).toBe(true);
  });
});
