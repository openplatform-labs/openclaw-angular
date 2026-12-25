import { TestBed } from "@angular/core/testing";
import { restorePropertyDescriptor } from "@ui/test-helpers/property-descriptor.ts";
import { ConnectCommand } from "./connect-command";

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
const writeText = vi.fn<(text: string) => Promise<void>>();
const command = "openclaw connect https://gateway.example/j/synthetic-code --service";

function mount() {
  const fixture = TestBed.createComponent(ConnectCommand);
  const show = (value: string) => {
    fixture.componentRef.setInput("command", value);
    TestBed.tick();
  };
  show(command);
  const element = fixture.nativeElement as HTMLElement;
  return {
    show,
    element,
    surface: element.querySelector<HTMLElement>(".login-gate__command")!,
  };
}

function press(target: HTMLElement, key: string) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  restorePropertyDescriptor(navigator, "clipboard", clipboard);
});

describe("ConnectCommand", () => {
  it.each(["wrapper click", "Enter", " ", "copy icon"])(
    "copies once through %j",
    async (action) => {
      const { element, surface } = mount();
      if (action === "wrapper click") {
        surface.click();
      } else if (action === "copy icon") {
        element.querySelector<HTMLElement>("app-copy-button .icon")!.click();
      } else {
        expect(press(surface, action).defaultPrevented).toBe(true);
      }
      await vi.advanceTimersByTimeAsync(0);
      expect(writeText.mock.calls).toEqual([[command]]);
    },
  );

  it("copies the displayed command after it changes", async () => {
    const { show, element, surface } = mount();
    const next = "openclaw connect https://gateway.example/j/refreshed-code --service";
    show(next);
    expect(element.querySelector("code")?.textContent).toBe(next);
    expect(surface.getAttribute("aria-label")).toContain(next);
    surface.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText.mock.calls).toEqual([[next]]);
  });

  it("leaves unrelated keys to the enclosing dialog", () => {
    const { surface } = mount();
    expect(press(surface, "Escape").defaultPrevented).toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });
});
