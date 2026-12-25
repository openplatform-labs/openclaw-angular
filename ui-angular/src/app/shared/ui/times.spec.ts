import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ElapsedTime } from "./elapsed-time";
import { RelativeTime } from "./relative-time";

const NOW = 2_000_000_000;

@Component({
  imports: [ElapsedTime, RelativeTime],
  template: `
    @for (row of rows; track row) {
      <app-elapsed-time class="running" [startMs]="start()" [endMs]="end()" [paused]="paused()" />
      <app-elapsed-time class="finished" [startMs]="now - 5000" [endMs]="now" />
      <app-relative-time [timestampMs]="past()" />
    }
    <app-elapsed-time class="minutes" [startMs]="start()" [endMs]="end()" minimumUnit="minute" />
    <app-elapsed-time class="single" [startMs]="now - 7500000" [endMs]="now" singleUnit />
  `,
})
class Host {
  readonly now = NOW;
  readonly rows = Array.from({ length: 50 }, (_, index) => index);
  readonly start = signal<number | null>(NOW);
  readonly end = signal<number | null>(null);
  readonly past = signal<number | null | undefined>(NOW - 60_000);
  readonly paused = signal(false);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement as HTMLElement);
  TestBed.tick();
  const text = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector(selector)?.textContent.trim();
  return { fixture, host: fixture.componentInstance, text };
}

async function wait(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  vi.setSystemTime(NOW);
});

afterEach(() => vi.useRealTimers());

describe("times", () => {
  it("counts in many rows with one timer for each interval, and stops them", async () => {
    const { fixture, host, text } = mount();
    expect(text(".running")).toBe("1s");
    expect(text(".finished")).toBe("5s");
    expect(text("app-relative-time")).toBe("1m ago");
    await wait(0);
    expect(vi.getTimerCount()).toBe(2);
    await wait(3_000);
    expect(text(".running")).toBe("3s");
    expect(text(".minutes")).toBe("1m");
    await wait(62_000);
    expect(text(".running")).toBe("1m 5s");
    expect(text("app-relative-time")).toBe("2m ago");

    host.end.set(NOW + 90_000);
    host.past.set(null);
    await wait(0);
    expect(text(".running")).toBe("1m 30s");
    expect(text("app-relative-time")).toBe("");
    expect(vi.getTimerCount()).toBe(0);
    fixture.destroy();
  });

  it("writes one unit, or nothing without a start", async () => {
    const { fixture, host, text } = mount();
    expect(text(".single")).toBe("2h");
    host.start.set(null);
    await wait(0);
    expect(text(".running")).toBe("");
    fixture.destroy();
    await wait(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("stands still while it is paused", async () => {
    const { fixture, host, text } = mount();
    await wait(4_000);
    host.paused.set(true);
    await wait(0);
    const before = text(".running");
    await wait(5_000);
    expect(text(".running")).toBe(before);
    host.paused.set(false);
    await wait(0);
    expect(text(".running")).toBe("9s");
    fixture.destroy();
  });

  it("offers the date of a relative time", () => {
    const { fixture } = mount();
    const time = (fixture.nativeElement as HTMLElement).querySelector("time");
    expect(time?.getAttribute("datetime")).toBe(new Date(NOW - 60_000).toISOString());
    expect(time?.title).toMatch(/\d/u);
    fixture.destroy();
  });
});
