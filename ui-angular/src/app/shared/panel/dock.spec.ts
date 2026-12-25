import { Component, computed, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { loadDragPreview } from "@ui/app/drag-preview.ts";
import { createDockLayout } from "@ui/components/dock-layout.ts";
import { createDockPanelLayout } from "@ui/components/dock-panel-layout.ts";
import { DockPanel, readDock } from "./dock";

type Placement = "bottom" | "right" | "main";

@Component({
  imports: [DockPanel],
  template: `
    @if (dock().open) {
      <app-dock-panel
        label="Terminal"
        [resizeLabel]="resizeLabel()"
        [outerDocks]="outerDocks()"
        [embedded]="embedded()"
        [fullscreen]="fullscreen()"
        [dock]="dock()"
      >
        <p>Content</p>
      </app-dock-panel>
    }
  `,
})
class Host {
  private readonly revision = signal(0);
  readonly resizeLabel = signal("Resize terminal");
  readonly outerDocks = signal<string[]>([]);
  readonly embedded = signal(false);
  readonly fullscreen = signal(false);
  readonly layout = createDockLayout<Placement>({
    layout: createDockPanelLayout<Placement>({
      storageKey: "test.panel",
      minHeight: 140,
      minWidth: 320,
      defaultDock: "right",
      supportedDocks: ["bottom", "right", "main"],
      defaultHeight: 320,
      defaultWidth: 520,
    }),
    reservationPrefix: "terminal",
    isAvailable: () => true,
    isFullscreen: () => this.fullscreen(),
    notify: () => this.revision.update((value) => value + 1),
  });
  readonly dock = computed(() => {
    this.revision();
    return readDock(this.layout);
  });
}

let fixture: ComponentFixture<Host>;
let host: Host;
const root = () => fixture.nativeElement as HTMLElement;
const panel = () => root().querySelector<HTMLElement>("app-dock-panel")!;
const divider = () => root().querySelector<HTMLElement>("[role=separator]");
const reserved = (side: string) =>
  document.documentElement.style.getPropertyValue(`--oc-terminal-reserve-${side}`);

async function update(change: () => void): Promise<void> {
  change();
  await fixture.whenStable();
}

function press(key: string): void {
  divider()!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal("innerWidth", 1600);
  vi.stubGlobal("innerHeight", 1000);
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(root());
  fixture.autoDetectChanges();
  host.layout.connect();
  await update(() => host.layout.setOpen(true));
});

afterEach(() => {
  host.layout.dispose();
  fixture.destroy();
  document.documentElement.removeAttribute("style");
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("dock panel", () => {
  it("follows the placement and size of its controller", async () => {
    expect(panel().getAttribute("role")).toBe("region");
    expect(panel().getAttribute("aria-label")).toBe("Terminal");
    expect(panel().dataset["dock"]).toBe("right");
    expect(panel().style.getPropertyValue("--dock-size")).toBe("520px");
    await update(() => host.layout.setDock("bottom"));
    expect(panel().dataset["dock"]).toBe("bottom");
    expect(panel().style.getPropertyValue("--dock-size")).toBe("320px");
    await update(() => host.layout.setDock("main"));
    expect(panel().dataset["dock"]).toBe("main");
    expect(divider()).toBeNull();
    await update(() => host.layout.setOpen(false));
    expect(panel()).toBeNull();
  });

  it("keeps clear of the docks between it and the edge", async () => {
    expect(panel().style.getPropertyValue("--dock-right")).toBe("calc(0px)");
    await update(() => host.outerDocks.set(["terminal", "browser"]));
    expect(panel().style.getPropertyValue("--dock-right")).toBe(
      "calc(0px + var(--oc-terminal-reserve-right, 0px) + var(--oc-browser-reserve-right, 0px))",
    );
    expect(panel().style.getPropertyValue("--dock-bottom")).toContain(
      "var(--oc-browser-reserve-bottom, 0px)",
    );
  });

  it("has a fixed size inside another panel, over the window and without a label", async () => {
    expect(divider()).not.toBeNull();
    await update(() => host.embedded.set(true));
    expect(panel().dataset["dock"]).toBe("embedded");
    expect(divider()).toBeNull();
    await update(() => {
      host.embedded.set(false);
      host.fullscreen.set(true);
    });
    expect(panel().dataset["dock"]).toBe("fullscreen");
    expect(divider()).toBeNull();
    await update(() => {
      host.fullscreen.set(false);
      host.resizeLabel.set("");
    });
    expect(panel().dataset["dock"]).toBe("right");
    expect(divider()).toBeNull();
  });
});

describe("dock resizer", () => {
  it("resizes with the keyboard and stores the size", async () => {
    expect(divider()!.getAttribute("aria-label")).toBe("Resize terminal");
    expect(divider()!.getAttribute("aria-orientation")).toBe("vertical");
    expect(divider()!.getAttribute("aria-valuenow")).toBe("68");
    press("ArrowRight");
    await fixture.whenStable();
    expect(host.layout.width).toBeCloseTo(488);
    expect(panel().style.getPropertyValue("--dock-size")).toBe(host.dock().size);
    expect(divider()!.getAttribute("aria-valuenow")).toBe("70");
    expect(reserved("right")).toBe(host.dock().size);
    expect(JSON.parse(localStorage.getItem("test.panel")!)).toMatchObject({ dock: "right" });

    await update(() => host.layout.setDock("bottom"));
    expect(divider()!.getAttribute("aria-orientation")).toBe("horizontal");
    press("ArrowUp");
    press("Home");
    await fixture.whenStable();
    expect(host.layout.height).toBe(800);
    press("End");
    expect(host.layout.height).toBe(140);
    expect(reserved("bottom")).toBe("140px");
  });

  it("previews a drag, and writes the page's size once at the end", async () => {
    await loadDragPreview();
    const handle = divider()!;
    Object.assign(handle, {
      setPointerCapture: () => undefined,
      releasePointerCapture: () => undefined,
      hasPointerCapture: () => true,
    });
    const point = (type: string, clientX: number) =>
      handle.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          pointerId: 1,
          clientX,
        }),
      );
    const setRoot = vi.spyOn(document.documentElement.style, "setProperty");
    point("pointerdown", 1080);
    point("pointermove", 1180);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await fixture.whenStable();
    expect(divider()).toBe(handle);
    expect(handle.classList.contains("dragging")).toBe(true);
    expect(parseFloat(panel().style.getPropertyValue("--dock-size"))).toBeCloseTo(420);
    expect(setRoot).not.toHaveBeenCalled();
    expect(document.querySelector("style[data-drag-preview]")).not.toBeNull();
    point("pointerup", 1180);
    await fixture.whenStable();
    expect(parseFloat(reserved("right"))).toBeCloseTo(420);
    expect(document.querySelector("style[data-drag-preview]")).toBeNull();
    expect(JSON.parse(localStorage.getItem("test.panel")!)).toMatchObject({
      width: expect.closeTo(420),
    });
  });
});
