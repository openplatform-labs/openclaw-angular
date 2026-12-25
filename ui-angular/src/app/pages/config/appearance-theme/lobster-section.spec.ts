import type { ThemeCatalogEntry } from "@openclaw/gateway-protocol/theme";
import {
  renderAppearancePart,
  required,
} from "../appearance-preferences/testing/appearance-fixture";
import { LobsterSection } from "./lobster-section";

const quiet = (branding: Partial<ThemeCatalogEntry>): ThemeCatalogEntry => ({
  id: "user/quiet",
  name: "Quiet",
  description: "Test theme",
  source: "user",
  modes: ["dark"],
  ...branding,
});

function audioContext() {
  const param = () => ({ setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() });
  const constructed = vi.fn(function MockAudioContext() {
    return {
      state: "running",
      currentTime: 0,
      destination: {},
      resume: vi.fn(),
      close: vi.fn(() => Promise.resolve()),
      createOscillator: () => ({
        type: "sine",
        frequency: param(),
        connect: (node: unknown) => node,
        start: vi.fn(),
        stop: vi.fn(),
      }),
      createGain: () => ({ gain: param(), connect: vi.fn() }),
    };
  });
  vi.stubGlobal("AudioContext", constructed);
  onTestFinished(() => void vi.unstubAllGlobals());
  return constructed;
}

it("hides the collection and the visits without changing what is stored", () => {
  const { element, patch } = renderAppearancePart(LobsterSection, {
    theme: "user/quiet",
    themeCatalog: { themes: [quiet({ lobsterdex: false })], error: null },
    lobsterPetSounds: true,
    lobsterdexHref: "/settings/lobsterdex",
  });
  expect(element.querySelector(".settings-row")).toBeNull();
  expect(patch).not.toHaveBeenCalled();
});

it("previews the sounds only when the person turns them on", () => {
  const constructed = audioContext();
  const { patch, row } = renderAppearancePart(LobsterSection);
  expect(constructed).not.toHaveBeenCalled();
  row("local.lobsterPetSounds").click();
  expect(constructed).toHaveBeenCalledOnce();
  expect(patch).toHaveBeenLastCalledWith({ lobsterPetSounds: true });
  row("local.lobsterPetSounds").click();
  expect(constructed).toHaveBeenCalledOnce();
  expect(patch).toHaveBeenLastCalledWith({ lobsterPetSounds: false });
});

it("opens the Lobsterdex from its own row", () => {
  const { element, props } = renderAppearancePart(LobsterSection, {
    lobsterdexHref: "/settings/lobsterdex",
  });
  const link = required<HTMLAnchorElement>(element, "a.lobsterdex__open");
  expect(link.id).toBe("appearance.lobsterdex");
  expect(link.getAttribute("href")).toBe("/settings/lobsterdex");
  expect(link.textContent).toContain("visited");
  link.click();
  expect(props().onOpenLobsterdex).toHaveBeenCalledOnce();
});
