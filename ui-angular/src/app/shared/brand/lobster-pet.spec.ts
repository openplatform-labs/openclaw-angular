import { TestBed } from "@angular/core/testing";
import { getLobsterdex } from "@ui/components/lobster-dex.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import {
  arrive,
  createPet,
  spritePresent,
  type LobsterPetElement,
} from "@ui/components/lobster-pet.test-support.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_ARTWORK_LOADER } from "./theme-branding";

// The cases of ui/src/components/lobster-pet-visitors.test.ts. It replaces an export of a module,
// which the browser's modules do not allow, so it cannot run here itself. lobster-pet.test.ts and
// lobster-pet-geometry.test.ts do; see the *-source.spec.ts files.

const VERSION_KEY = "openclaw.control.lobsterpet.gatewayVersion.v1";
const RESIDENT = ".lobster-pet:not(.lobster-pet--passer)";
const PASSER = ".lobster-pet--passer";
const visitorPool = () => ["penguin", "fedora"];

async function tick(element: LobsterPetElement, ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
  await element.updateComplete;
}
async function update(element: LobsterPetElement, props: Partial<LobsterPetElement>, elapsed = 0) {
  Object.assign(element, props);
  await element.updateComplete;
  if (elapsed) {
    await tick(element, elapsed);
  }
}
async function crossingPet(
  seed = 21,
  props: Partial<LobsterPetElement> = {},
  mode: LobsterPetElement["mode"] = "idle",
) {
  const element = createPet(seed, mode);
  await update(element, { residentEnabled: false, critters: visitorPool(), ...props }, 9_000);
  return element;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("openclaw-lobster-pet", () => {
  it("defers the upgrade bindle until the resident arrives", async () => {
    vi.setSystemTime(new Date("2026-07-09T12:00:00"));
    localStorage.setItem(VERSION_KEY, "2026.6.1");
    const element = createPet(42);
    element.residentEnabled = false;
    element.gatewayVersion = "2026.7.1";
    await element.updateComplete;
    expect(localStorage.getItem(VERSION_KEY)).toBe("2026.6.1");
    expect(element.querySelector(".lob-bindle")).toBeNull();
    element.residentEnabled = true;
    await arrive(element);
    expect(element.querySelector(".lob-bindle")).not.toBeNull();
    expect(element.querySelector(".lobster-pet")?.getAttribute("title")).toContain("just moved in");
    expect(localStorage.getItem(VERSION_KEY)).toBe("2026.7.1");
  });

  it.each([
    [9, ".lobster-pet--duck"],
    [104, ".lobster-bottle"],
  ])("keeps visitor %s independent of the disabled resident", async (seed, selector) => {
    const element = await crossingPet(seed, {}, "offline");
    expect(element.querySelector(selector)).not.toBeNull();
    expect(element.querySelector(RESIDENT)).toBeNull();
    expect(getLobsterdex().size).toBe(0);
    await update(element, { visitsEnabled: false });
    expect(element.querySelector(".lobster-pet, .lobster-bottle")).toBeNull();
    await tick(element, 100);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retires an active resident at once and never summons it for offline or long runs", async () => {
    const element = createPet(42, "offline");
    await element.updateComplete;
    vi.advanceTimersToNextFrame();
    await element.updateComplete;
    expect(spritePresent(element)).toBe(true);
    for (const [props, delay, present] of [
      [{ residentEnabled: false }, 0, false],
      [{ mode: "busy" }, 600_500, false],
      [{ mode: "offline" }, 0, false],
      [{ residentEnabled: true }, 0, true],
    ] as const) {
      await update(element, props, delay);
      expect(spritePresent(element)).toBe(present);
    }
  });

  it.each(["penguin", "fedora"])("refreshes a crossing's pool to %s", async (kind) => {
    const element = await crossingPet();
    const crossing = element.querySelector(".lobster-pet--penguin");
    expect(crossing).not.toBeNull();

    await update(element, { critters: visitorPool() });
    expect(element.querySelector(".lobster-pet--penguin")).toBe(crossing);

    await update(element, { critters: [kind] });
    expect(element.querySelector(PASSER)).toBe(kind === "penguin" ? crossing : null);
    await tick(element, 13_000);
    expect(element.querySelector(PASSER)).toBeNull();

    await update(element, { critters: visitorPool() }, 20_000);
    expect(element.querySelector(PASSER)).toBeNull();

    await update(element, { seed: 55 }, 9_000);
    expect(element.querySelector(".lobster-pet--fedora")).not.toBeNull();
  });

  it("publishes the resident's greeting at a visitor's midpoint", async () => {
    vi.setSystemTime(new Date("2026-07-09T12:00:00"));
    localStorage.setItem(
      "openclaw.control.lobsterpet.familiarity.v1",
      JSON.stringify({ visits: 15, shoos: 0 }),
    );
    const element = createPet(21);
    await element.updateComplete;
    await tick(element, 13_902);
    const resident = element.querySelector(RESIDENT);
    expect(resident?.classList.contains("lobster-pet--act-wave")).toBe(false);
    await tick(element, 1);
    expect(resident?.classList.contains("lobster-pet--act-wave")).toBe(true);
  });

  it("earns the golden ledge trim once the Lobsterdex is complete", async () => {
    const dex = Object.fromEntries(LOBSTER_PET_PALETTES.map(({ id }) => [id, {}]));
    localStorage.setItem("openclaw.control.lobsterdex.v1", JSON.stringify(dex));
    const element = createPet(42);
    await element.updateComplete;
    expect(element.hasAttribute("data-dex-complete")).toBe(true);
    for (const [props, complete] of [
      [{ residentEnabled: false }, false],
      [{ residentEnabled: true }, true],
      [{ visitsEnabled: false }, false],
    ] as const) {
      await update(element, props);
      expect(element.hasAttribute("data-dex-complete")).toBe(complete);
    }
  });
});

describe("a visitor of a theme plugin", () => {
  const load = vi.fn<(url: string) => Promise<string | null>>();
  beforeEach(() => {
    load.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: THEME_ARTWORK_LOADER, useValue: load }],
    });
  });

  it.each([
    ["stranger", "a plugin visitor", 11_000],
    ["ferris", "a crab, allegedly", 5_000],
  ])(
    "keeps the declared %s artwork and crossing across refreshes",
    async (kind, title, crossMs) => {
      load.mockImplementation((url) => Promise.resolve(`blob:${url}`));
      const element = await crossingPet(21, {
        critters: [kind],
        critterArtwork: { [kind]: { url: `/${kind}?v=1`, title, crossMs: 5_000 } },
      });
      const passer = element.querySelector<HTMLElement>(PASSER)!;
      const image = () => passer.querySelector(".lobster-pet__body img")?.getAttribute("src");
      expect(passer.title).toBe(title);
      expect(passer.style.getPropertyValue("--lob-cross")).toBe(`${crossMs}ms`);
      expect(image()).toBe(`blob:/${kind}?v=1`);
      expect(passer.querySelector("svg")).toBeNull();

      if (kind === "ferris") {
        await update(
          element,
          { critterArtwork: { ferris: { url: "/ferris?v=2", crossMs: 90_000 } } },
          20,
        );
        expect(element.querySelector(PASSER)).toBe(passer);
        expect(passer.title).toBe("ferris");
        expect(image()).toBe("blob:/ferris?v=2");
        expect(passer.style.getPropertyValue("--lob-cross")).toBe("5000ms");
        await update(element, { critters: [] });
        expect(element.querySelector(PASSER)).toBeNull();
      }
    },
  );

  it("stays while its artwork loads or fails, and forgets artwork that comes too late", async () => {
    const answers = [1, 2, 3].map(() => Promise.withResolvers<string | null>());
    answers.forEach(({ promise }) => load.mockReturnValueOnce(promise));
    const artwork = (version: number) => ({
      critterArtwork: { ferris: { url: `/ferris?v=${version}`, crossMs: 5_000 } },
    });
    const element = await crossingPet(21, { critters: ["ferris"], ...artwork(1) });
    const passer = element.querySelector(PASSER)!;
    expect(load).toHaveBeenCalledOnce();
    expect(passer.querySelector("img, svg")).toBeNull();
    answers[0]!.resolve("blob:first");
    await tick(element, 20);
    const image = passer.querySelector("img.lobster-pet__svg");
    expect(image?.getAttribute("src")).toBe("blob:first");
    expect(image?.getAttribute("alt")).toBe("");

    await update(element, artwork(2), 20);
    expect(load).toHaveBeenCalledTimes(2);
    expect(passer.querySelector("img, svg")).toBeNull();
    answers[1]!.reject(new Error("Synthetic artwork unavailable"));
    await tick(element, 20);
    expect(element.querySelector(PASSER)).toBe(passer);
    expect(passer.querySelector("img, svg")).toBeNull();

    await update(element, artwork(3), 20);
    expect(load).toHaveBeenCalledTimes(3);
    await update(element, { critters: [] });
    answers[2]!.resolve("blob:late");
    await tick(element, 20);
    expect(element.querySelector(PASSER)).toBeNull();
    expect(element.querySelector("img")).toBeNull();
  });
});
