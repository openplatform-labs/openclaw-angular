import type { TabIconPreference } from "@openclaw/gateway-protocol/schema/tab-icon";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import type { ConfigPageProps } from "../appearance-preferences/config-props";
import {
  renderAppearancePart,
  required,
} from "../appearance-preferences/testing/appearance-fixture";
import { TabIconRow } from "./tab-icon-row";

const AGENT = "Agent avatar";
const palettes = (...ids: string[]) => LOBSTER_PET_PALETTES.filter(({ id }) => ids.includes(id));

/** The choice is stored at once, as on the page. */
function setup(overrides: Partial<ConfigPageProps> = {}) {
  const setTabIconMode = vi.fn((tabIcon: TabIconPreference) => part.update({ tabIcon }));
  const part = renderAppearancePart(TabIconRow, {
    tabIcon: "default",
    setTabIconMode,
    ...overrides,
  });
  const { element } = part;
  return {
    ...part,
    setTabIconMode,
    pick: (name: string) => required<HTMLButtonElement>(element, `button[aria-label="${name}"]`),
    picks: () => element.querySelectorAll(".settings-tab-icon__pick").length,
    pressed: () =>
      [...element.querySelectorAll('.settings-tab-icon__pick[aria-pressed="true"]')].map((pick) =>
        pick.getAttribute("aria-label"),
      ),
    shape: () =>
      element
        .querySelector('[id="appearance.tabIconShape"]')
        ?.querySelector<HTMLElementTagNameMap["cds-radio-button-group"]>("cds-radio-button-group")
        ?.value ?? null,
  };
}

it("keeps one source picker and offers shapes only for the picture of the agent", async () => {
  const { element, pick, picks, pressed, props, settled, shape } = setup({
    tabIconLobsters: palettes("crimson", "pixel"),
  });
  expect(shape()).toBeNull();
  expect(picks()).toBe(4);
  expect(pressed()).toEqual(["Default"]);
  pick(AGENT).click();
  expect(props().tabIcon).toBe("agent:circle");
  expect(shape()).toBe("circle");
  await settled();
  required(element, 'cds-radio-button[value="square"]').click();
  expect(props().tabIcon).toBe("agent");
  expect(pressed()).toEqual([AGENT]);
  pick("Sprite").click();
  expect(props().tabIcon).toBe("lobster:pixel");
  expect(shape()).toBeNull();
  expect(pressed()).toEqual(["Sprite"]);
  expect(pick("Sprite").querySelector("svg.lobster-pet__svg")?.childElementCount).toBeGreaterThan(
    0,
  );
});

it("hides collected artwork without changing the preference and restores it when enabled", () => {
  const { pick, picks, pressed, props, setTabIconMode, update } = setup({
    tabIcon: "lobster:crimson",
    lobsterdexEnabled: false,
    tabIconLobsters: palettes("crimson"),
  });
  expect(picks()).toBe(2);
  expect(pressed()).toEqual(["Default"]);
  expect(props().tabIcon).toBe("lobster:crimson");
  expect(setTabIconMode).not.toHaveBeenCalled();
  update({ lobsterdexEnabled: true });
  expect(picks()).toBe(3);
  expect(pick("Default").getAttribute("aria-pressed")).toBe("false");
  expect(pressed()).toHaveLength(1);
});

it.each([
  ["agent", "square"],
  ["agent:rounded", "rounded"],
  ["agent:circle", "circle"],
] as const)("keeps the saved %s shape when its source is clicked again", (tabIcon, name) => {
  const { pick, pressed, props, shape } = setup({ tabIcon });
  expect(pressed()).toEqual([AGENT]);
  const agent = pick(AGENT);
  const preview = required(agent, ".identity-avatar--agent");
  agent.click();
  expect(props().tabIcon).toBe(tabIcon);
  expect(shape()).toBe(name);
  expect(required(pick(AGENT), ".identity-avatar--agent")).toBe(preview);
  expect(preview.dataset["avatarShape"]).toBe("circle");
  pick("Default").click();
  expect(props().tabIcon).toBe("default");
  expect(pressed()).toEqual(["Default"]);
});

it("keeps a choice that is not unlocked here, and says when the collection is empty", () => {
  const { element, picks, pressed, setTabIconMode, update } = setup({ tabIcon: "lobster:gold" });
  expect(element.textContent).toContain("isn’t unlocked in this browser");
  expect(picks()).toBe(2);
  expect(pressed()).toEqual(["Default"]);
  expect(setTabIconMode).not.toHaveBeenCalled();
  update({ tabIcon: "default" });
  expect(element.textContent).toContain("No lobsters unlocked");
});

it("shows the picture of the agent, and the icon of OpenClaw without one", () => {
  const source = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";
  const { pick, update } = setup({ tabIconAgentAvatar: source });
  const agent = pick(AGENT);
  expect(required(agent, ".identity-avatar__image").getAttribute("src")).toBe(source);
  expect(required(pick("Default"), "img").getAttribute("src")).toContain("favicon.svg");
  update({ tabIcon: "agent", tabIconAgentAvatar: null });
  expect(agent.getAttribute("aria-pressed")).toBe("true");
  expect(agent.querySelector(".identity-avatar__image")).toBeNull();
  expect(agent.querySelector(".identity-avatar__fallback img")).not.toBeNull();
});

it("previews the browser tab and three masks of the same artwork", () => {
  const { element } = setup();
  const masks = [
    ...element.querySelectorAll<HTMLImageElement>(".settings-tab-icon__home-screen-masks img"),
  ];
  expect(masks.map(({ alt }) => alt)).toEqual([
    "Apple (iPhone and iPad)",
    "Android · Round",
    "Android · Rounded square",
  ]);
  expect(new Set(masks.map(({ src }) => src)).size).toBe(1);
  expect(required(element, ".settings-tab-icon__home-screen-title").textContent).toContain(
    "Home Screen",
  );
});

it("shakes the tab of the picture instead of closing it, unless motion is reduced", () => {
  const { element, pick, props } = setup();
  const tab = required(element, ".settings-tab-icon__browser-tab");
  const cancel = vi.fn();
  // SAFETY: the preview only cancels the animation.
  const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
  tab.animate = animate;
  let matches = false;
  const media = vi
    .spyOn(window, "matchMedia")
    .mockImplementation(() => ({ matches }) as MediaQueryList);
  onTestFinished(() => media.mockRestore());
  const close = pick("Close preview tab");
  close.click();
  expect(animate).toHaveBeenCalledOnce();
  close.click();
  expect(cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenCalledTimes(2);
  matches = true;
  close.click();
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(animate).toHaveBeenCalledTimes(2);
  expect(tab.isConnected).toBe(true);
  expect(props().tabIcon).toBe("default");
});
