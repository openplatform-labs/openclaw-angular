import { TestBed } from "@angular/core/testing";
import { PluginSvgIcon } from "./plugin-svg-icon";

async function render(iconSvg?: string) {
  const fixture = TestBed.createComponent(PluginSvgIcon);
  const set = async (name: string, value: unknown) => {
    fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
  };
  await set("icon", "plug");
  await set("iconSvg", iconSvg);
  const root = fixture.nativeElement as HTMLElement;
  return {
    root,
    set,
    probe: () => root.querySelector("img"),
    glyph: () => root.querySelector("svg"),
  };
}

it("shows the named icon without a file, in the wanted size", async () => {
  const { root, set, probe, glyph } = await render();
  expect(glyph()).not.toBeNull();
  expect(probe()).toBeNull();
  expect(root.getAttribute("aria-hidden")).toBe("true");
  expect(root.style.getPropertyValue("--plugin-svg-icon-size")).toBe("15px");
  await set("size", 24);
  expect(root.style.getPropertyValue("--plugin-svg-icon-size")).toBe("24px");
});

it("uses a file as a mask only, and drops one that cannot be decoded", async () => {
  const { root, set, probe, glyph } = await render("data:image/svg+xml,a");
  expect(root.querySelector("i")).not.toBeNull();
  expect(glyph()).toBeNull();
  expect(probe()!.hidden).toBe(true);
  probe()!.dispatchEvent(new Event("error"));
  await set("icon", "star");
  expect(root.querySelector("i")).toBeNull();
  expect(glyph()).not.toBeNull();
  await set("iconSvg", "data:image/svg+xml,b");
  expect(root.querySelector("i")).not.toBeNull();
});

it("cannot be led out of the address by a quote or a line break", async () => {
  const { root } = await render(`data:image/svg+xml,"),url("https://example.com/\\a\n`);
  const mask = root.querySelector("i")!.style.maskImage;
  expect(mask.match(/"/gu)).toHaveLength(2);
  expect(mask).toContain("%22),url(%22https://example.com/%5Ca%0A");
});
