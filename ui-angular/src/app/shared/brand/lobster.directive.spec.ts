import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { canonicalLobsterLook } from "@ui/components/lobster-pet-identity.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { loadLobsterImage } from "@ui/components/lobster-image.ts";
import { describe, expect, it } from "vitest";
import { AVATAR_HATS } from "./artwork/hats";
import type { Art } from "./art";
import { ArtDirective } from "./art.directive";
import { LobsterDirective } from "./lobster.directive";
import { renderLobsterSvg } from "./lobster-pet-look";

const lookOf = (id: string) =>
  canonicalLobsterLook(LOBSTER_PET_PALETTES.find((palette) => palette.id === id)!);

@Component({
  imports: [ArtDirective, LobsterDirective],
  template: `
    <svg
      [appLobster]="look()"
      [grumpy]="grumpy()"
      [sleeping]="sleeping()"
      [reading]="reading()"
      standalone
    ></svg>
    <span [appArt]="hat()"></span>
  `,
})
class Host {
  readonly look = signal(lookOf("crimson"));
  readonly grumpy = signal(false);
  readonly sleeping = signal(false);
  readonly reading = signal(false);
  readonly hat = signal<Art>(AVATAR_HATS.crown);
}

function mount() {
  const fixture = TestBed.createComponent(Host);
  TestBed.tick();
  const host = fixture.nativeElement as HTMLElement;
  const eyes = (state: "open" | "closed") =>
    host.querySelector<SVGElement>(`.lob-eye-${state}`)!.style.cssText;
  return { host, state: fixture.componentInstance, eyes };
}

describe("svg[appLobster]", () => {
  it("is decoration with the original frame and brings the lobster styles once", () => {
    const { host } = mount();
    mount();
    const svg = host.querySelector("svg")!;
    expect(svg.getAttribute("class")).toBe("lobster-pet__svg");
    expect(svg.getAttribute("viewBox")).toBe("0 0 120 105");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    const styles = [...document.head.querySelectorAll("style")].filter((style) =>
      style.textContent.includes(".lobster-pet__motion"),
    );
    expect(styles).toHaveLength(1);
    expect(document.head.firstElementChild).toBe(styles[0]);
  });

  it("closes the eyes for sleep and opens them for a book", () => {
    const { state, eyes, host } = mount();
    expect([eyes("open"), eyes("closed")]).toEqual(["", "display: none;"]);
    state.sleeping.set(true);
    TestBed.tick();
    expect([eyes("open"), eyes("closed")]).toEqual(["display: none;", "opacity: 1;"]);
    expect(host.querySelector(".lob-eye-peek")).not.toBeNull();
    state.reading.set(true);
    TestBed.tick();
    expect([eyes("open"), eyes("closed")]).toEqual(["", "display: none;"]);
    expect(host.querySelector(".lob-eye-peek")).toBeNull();
    expect(host.querySelector(".lob-reading-book")).not.toBeNull();
  });

  it("keeps the shapes that stay, so that their animations go on", () => {
    const { host, state } = mount();
    const claw = host.querySelector(".lob-claw--r");
    const dome = host.querySelector(".lob-standard-dome");
    const count = host.querySelectorAll("svg *").length;
    state.grumpy.set(true);
    TestBed.tick();
    expect(host.querySelectorAll("svg *").length).toBeGreaterThan(count);
    expect(host.querySelector(".lob-claw--r")).toBe(claw);
    state.look.set({ ...lookOf("lumen"), accessory: "crown" });
    TestBed.tick();
    expect(host.querySelector(".lob-standard-dome")).toBe(dome);
    expect(host.querySelector(".lob-lumen")).not.toBeNull();
    state.look.set(lookOf("pixel"));
    TestBed.tick();
    expect(host.querySelector(".lob-standard-dome")).toBeNull();
    expect(host.querySelector(".lob-pixel-frame")).not.toBeNull();
  });
});

describe("[appArt]", () => {
  it("draws the art and replaces it", () => {
    const { host, state } = mount();
    const span = host.querySelector("span")!;
    expect(span.querySelectorAll(".identity-avatar__hat-svg")).toHaveLength(1);
    expect(span.querySelector("g")!.getAttribute("transform")).toContain("translate(-60 -11)");
    state.hat.set(AVATAR_HATS.fedora);
    TestBed.tick();
    expect(span.children).toHaveLength(1);
    expect(span.querySelectorAll("ellipse")).toHaveLength(1);
  });
});

describe("renderLobsterSvg", () => {
  it("gives ui/src a lobster without a component", async () => {
    const drawing = renderLobsterSvg(lookOf("shellvis"), { bindle: true });
    expect(drawing.firstElementChild!.tagName).toBe("svg");
    expect(drawing.querySelector(".lob-claw--r .lob-microphone")).not.toBeNull();
    expect(drawing.querySelector(".lob-bindle")).toBeNull();
    expect(
      renderLobsterSvg(lookOf("shellvis"), { shell: true }).querySelector(".lob-microphone"),
    ).toBeNull();
    // Pictures need a browser; an unknown palette must not.
    expect(await loadLobsterImage("no-such-palette")).toBeNull();
  });
});
