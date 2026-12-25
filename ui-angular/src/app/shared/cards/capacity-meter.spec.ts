import { TestBed } from "@angular/core/testing";
import { CapacityMeter, type CapacityMeterValue } from "./capacity-meter";

async function render(value: CapacityMeterValue) {
  const fixture = TestBed.createComponent(CapacityMeter);
  fixture.componentRef.setInput("value", value);
  fixture.componentRef.setInput("tone", "accent");
  fixture.componentRef.setInput("label", "Two of four");
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    root,
    pips: () => [...root.querySelectorAll(".pip")].map((pip) => pip.classList.contains("filled")),
    width: () => root.querySelector<HTMLElement>(".fill")?.style.width,
  };
}

it("is one picture with a name and a tone", async () => {
  const { root } = await render({ total: 4, used: 2 });
  expect(root.getAttribute("role")).toBe("img");
  expect(root.getAttribute("aria-label")).toBe("Two of four");
  expect(root.dataset["tone"]).toBe("accent");
});

it("draws a pip for each of up to twelve places", async () => {
  const { fixture, pips, width } = await render({ total: 4, used: 1 });
  expect(pips()).toEqual([true, false, false, false]);
  fixture.componentRef.setInput("value", { total: 3, used: null });
  await fixture.whenStable();
  expect(pips()).toEqual([false, false, false]);
  fixture.componentRef.setInput("value", { total: 12, used: 12 });
  await fixture.whenStable();
  expect(pips()).toHaveLength(12);
  expect(width()).toBeUndefined();
});

it("draws a bar for more places and for a share, between 0 and 100 percent", async () => {
  const { fixture, pips, width } = await render({ total: 40, used: 10 });
  expect(pips()).toEqual([]);
  expect(width()).toBe("25%");
  for (const [percent, expected] of [
    [62, "62%"],
    [130, "100%"],
    [-5, "0%"],
  ] as const) {
    fixture.componentRef.setInput("value", { percent });
    await fixture.whenStable();
    expect(width()).toBe(expected);
  }
  fixture.componentRef.setInput("value", { total: 40, used: null });
  await fixture.whenStable();
  expect(width()).toBe("0%");
});
