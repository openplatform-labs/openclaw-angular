import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Sparkline, type SparklineSample } from "./sparkline";

@Component({
  imports: [Sparkline],
  template: `
    <app-sparkline
      label="Ping"
      [sub]="sub()"
      [samples]="samples()"
      [format]="format"
      [floorMax]="floorMax()"
      [autorange]="autorange()"
      [stackColors]="colors()"
      [plainLabel]="plainLabel()"
    />
  `,
})
class Host {
  readonly plainLabel = signal(false);
  readonly sub = signal("");
  readonly samples = signal<readonly SparklineSample[]>([]);
  readonly floorMax = signal(0);
  readonly autorange = signal(false);
  readonly colors = signal<readonly string[]>([]);
  readonly format = (value: number) => `${value} ms`;
}

const series = (...values: number[]): SparklineSample[] =>
  values.map((value, index) => ({ value, at: index * 10_000 }));

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const element = fixture.nativeElement as HTMLElement;
  const find = (selector: string) => element.querySelector<HTMLElement>(selector);
  return {
    host: fixture.componentInstance,
    find,
    value: () => find(".value")?.textContent.replace(/\s+/gu, " ").trim(),
    line: () => find("polyline")?.getAttribute("points"),
  };
}

describe("sparkline", () => {
  it("shows the last value, and a line from the second sample on", () => {
    const { host, find, value, line } = mount();
    expect(value()).toBe("–");
    host.samples.set(series(5));
    host.sub.set("p50");
    TestBed.tick();
    expect(value()).toBe("5 ms");
    expect(find(".sub")?.textContent).toBe("p50");
    expect(find(".chart")).toBeNull();
    host.samples.set(series(0, 10, 5));
    TestBed.tick();
    expect(value()).toBe("5 ms");
    expect(line()).toBe("0,40 50,4 100,22");
    host.floorMax.set(20);
    TestBed.tick();
    expect(line()).toBe("0,40 50,22 100,31");
  });

  it("marks a label that keeps its capitals", () => {
    const { host, find } = mount();
    expect(find("app-sparkline")?.classList.contains("plain-label")).toBe(false);
    host.plainLabel.set(true);
    TestBed.tick();
    expect(find("app-sparkline")?.classList.contains("plain-label")).toBe(true);
  });

  it("starts the scale near the lowest sample", () => {
    const { host, line } = mount();
    host.samples.set(series(100, 110));
    host.autorange.set(true);
    TestBed.tick();
    expect(line()).toBe("0,28 100,4");
  });

  it("reads the sample under the pointer and how old it is", () => {
    const { host, find, value } = mount();
    host.samples.set(series(1, 2, 3));
    TestBed.tick();
    const chart = find(".chart")!;
    chart.getBoundingClientRect = () => new DOMRect(100, 0, 200, 40);
    const move = (clientX: number) => {
      chart.dispatchEvent(new MouseEvent("pointermove", { clientX }));
      TestBed.tick();
    };
    move(110);
    expect(value()).toBe("1 ms −20s");
    expect(find(".hairline")?.style.left).toBe("0%");
    move(900);
    expect(value()).toBe("3 ms");
    move(200);
    expect(value()).toBe("2 ms −10s");
    host.samples.set(series(9));
    TestBed.tick();
    expect(value()).toBe("9 ms");
    host.samples.set(series(1, 2, 3));
    TestBed.tick();
    move(200);
    find(".chart")?.dispatchEvent(new MouseEvent("pointerleave"));
    TestBed.tick();
    expect(value()).toBe("3 ms");
    expect(find(".hairline")).toBeNull();
  });

  it("stacks the parts and leaves a gap where they are not known", () => {
    const { host, find } = mount();
    host.colors.set(["red", "blue"]);
    host.samples.set(
      series(10, 10, 10, 10, 10).map((sample, index) =>
        index === 2 ? sample : { ...sample, stack: [5, 5] },
      ),
    );
    TestBed.tick();
    const layers = [...find("svg")!.querySelectorAll<SVGPolygonElement>(".layer")];
    expect(layers.map((layer) => layer.style.fill)).toEqual(["red", "red", "blue", "blue"]);
    expect(layers[0]?.getAttribute("points")).toBe("0,22 25,22 25,40 0,40");
    expect(layers[2]?.getAttribute("points")).toBe("0,4 25,4 25,22 0,22");
  });
});
