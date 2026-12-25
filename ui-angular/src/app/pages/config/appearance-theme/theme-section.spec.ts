import { BUILTIN_THEMES, type ThemeCatalogEntry } from "@openclaw/gateway-protocol/theme";
import { normalizeThemePalette } from "@ui/app/theme-palette.ts";
import { i18n } from "@ui/i18n/index.ts";
import { waitForSettled } from "../../agents/state/testing/page-root";
import {
  button,
  enterText,
  renderAppearancePart,
  required,
} from "../appearance-preferences/testing/appearance-fixture";
import { ThemeSection } from "./theme-section";

const catalog = (...themes: ThemeCatalogEntry[]) => ({ error: null, themes });
const theme = (
  id: ThemeCatalogEntry["id"],
  name: string,
  overrides: Partial<ThemeCatalogEntry> = {},
): ThemeCatalogEntry => ({
  id,
  name,
  description: "Test theme",
  source: "user",
  modes: ["dark"],
  ...overrides,
});
const card = (root: ParentNode, id: string) =>
  required<HTMLButtonElement>(root, `[data-theme-id="${id}"]`);
const radio = (root: ParentNode, value: string) =>
  required<HTMLElementTagNameMap["cds-radio-button"]>(root, `cds-radio-button[value="${value}"]`);

it("localizes a palette failure captured before Settings opens", async () => {
  let failure: unknown;
  try {
    normalizeThemePalette("light", {}, undefined);
  } catch (error) {
    failure = error;
  }
  const original = i18n.t.bind(i18n);
  const translate = vi
    .spyOn(i18n, "t")
    .mockImplementation((key, params) =>
      key === "configView.appearance.themeImport.missingToken"
        ? `Localized missing ${params?.["token"]}`
        : original(key, params),
    );
  onTestFinished(() => translate.mockRestore());
  const { element } = renderAppearancePart(ThemeSection, {
    themeCatalog: { themes: [], error: failure instanceof Error ? failure : String(failure) },
  });
  await waitForSettled(() => expect(element.textContent).toContain("Localized missing background"));
});

it("keeps the defaults of the account editable", async () => {
  const { props, row, element, settled } = renderAppearancePart(ThemeSection, {
    themeOverridden: true,
    themeProvenance: "synced",
    themeModeOverridden: true,
    themeModeProvenance: "synced",
  });
  await settled();
  expect(element.textContent).not.toContain("Default:");
  card(element, "claw").click();
  expect(props().setTheme).toHaveBeenCalledExactlyOnceWith("claw");
  radio(row("local.themeMode"), "system").click();
  expect(props().setThemeMode).toHaveBeenCalledExactlyOnceWith("system");
});

it("leaves what is chosen already alone", async () => {
  const { props, row, element, settled } = renderAppearancePart(ThemeSection);
  await settled();
  card(element, "claw").click();
  radio(row("local.themeMode"), "system").click();
  expect(props().setTheme).not.toHaveBeenCalled();
  expect(props().setThemeMode).not.toHaveBeenCalled();
  radio(row("local.themeMode"), "dark").click();
  expect(props().setThemeMode).toHaveBeenCalledExactlyOnceWith("dark");
});

it("shows pending synced preferences without claiming they already synced", () => {
  const { element } = renderAppearancePart(ThemeSection, { themeProvenance: "pending" });
  const scope = required(element, "#settings-appearance-theme .settings-section__scope");
  expect(scope.textContent).toContain("Waiting to sync.");
  expect(scope.textContent).not.toContain("Synced across your devices");
});

it("offers plugin and personal themes from the shared catalog with their descriptions", () => {
  const { element, props, update } = renderAppearancePart(ThemeSection, {
    themeCatalog: catalog(
      ...BUILTIN_THEMES,
      theme("space-pack/xenovessel", "Xenovessel", {
        description: "Alien theme",
        source: "plugin",
        pluginId: "space-pack",
      }),
      theme("user/candlelight", "Candlelight", { modes: ["light"] }),
    ),
  });
  const plugin = card(element, "space-pack/xenovessel");
  expect(plugin.title).toBe("Alien theme");
  expect(plugin.querySelector(".settings-theme-card__palette")).not.toBeNull();
  expect(plugin.querySelector(".settings-theme-card__icon")).toBeNull();
  plugin.click();
  expect(props().setTheme).toHaveBeenCalledWith("space-pack/xenovessel");
  const personal = card(element, "user/candlelight");
  expect(personal.textContent).toContain("Candlelight");
  for (const id of ["user/candlelight", "claw"] as const) {
    update({ theme: id });
    expect(card(element, "user/candlelight")).toBe(personal);
    expect(personal.getAttribute("aria-pressed")).toBe(String(id === "user/candlelight"));
    expect(personal.querySelector(".settings-theme-card__palette")).not.toBeNull();
  }
  expect(card(element, "custom").querySelector(".settings-theme-card__icon")).not.toBeNull();
});

it.each(["profile", "device-local"] as const)(
  "shows Claw while preserving an unavailable %s plugin selection",
  (provenance) => {
    const missing = "space-pack/xenovessel";
    const { element, props } = renderAppearancePart(ThemeSection, {
      theme: missing,
      themeOverridden: true,
      themeProvenance: provenance,
      themeCatalog: {
        ...catalog(...BUILTIN_THEMES),
        ...(provenance === "profile" ? { unavailableId: missing } : {}),
      },
    });
    expect(element.textContent).toContain(`${missing} is unavailable. Using Claw for now.`);
    expect(card(element, "claw").getAttribute("aria-pressed")).toBe("true");
    expect(required(element, '[data-accent-preset="default"]').classList).toContain(
      "settings-accent-theme--claw",
    );
    expect(props().theme).toBe(missing);
    card(element, "claw").click();
    expect(props().setTheme).toHaveBeenCalledWith("claw");
  },
);

it("offers an explicit retry when the theme catalog cannot load", () => {
  const { element, props, update } = renderAppearancePart(ThemeSection, {
    themeCatalog: { themes: [...BUILTIN_THEMES], error: "Theme palette temporarily unavailable" },
  });
  const alert = required(element, "app-inline-alert");
  expect(alert.getAttribute("role")).toBe("alert");
  expect(alert.textContent).toContain("Theme palette temporarily unavailable");
  button(alert, "Retry").click();
  expect(props().onRetryThemeCatalog).toHaveBeenCalledOnce();
  update({ themeCatalog: catalog(...BUILTIN_THEMES) });
  expect(element.querySelector("app-inline-alert")).toBeNull();
});

describe("accent", () => {
  it("uses dark ink on a light custom accent swatch", () => {
    const { element } = renderAppearancePart(ThemeSection, {
      accent: "#c3cfdb",
      accentProvenance: "device-local",
    });
    const custom = required(element, ".settings-accent-swatch--custom");
    expect(custom.style.getPropertyValue("--settings-accent-swatch-ink")).toBe("#000000");
    expect(custom.classList).toContain("settings-accent-swatch--active");
    expect(required(element, "#settings-accent-status").textContent).toBe("Custom color");
  });

  it("chooses ours, any colour, and that of the theme again", () => {
    const { element, props, update } = renderAppearancePart(ThemeSection);
    const preset = (id: string) =>
      required<HTMLButtonElement>(element, `[data-accent-preset="${id}"]`);
    expect(preset("default").getAttribute("aria-pressed")).toBe("true");
    preset("mint").click();
    expect(props().setAccent).toHaveBeenLastCalledWith("#52c99a");
    update({ accent: "#52c99a" });
    expect(preset("mint").getAttribute("aria-pressed")).toBe("true");
    expect(preset("default").getAttribute("aria-pressed")).toBe("false");
    const picker = required<HTMLInputElement>(element, "[data-accent-custom]");
    expect(picker.value).toBe("#52c99a");
    picker.value = "#123456";
    picker.dispatchEvent(new Event("input", { bubbles: true }));
    expect(props().setAccent).toHaveBeenLastCalledWith("#123456");
    preset("default").click();
    expect(props().setAccent).toHaveBeenLastCalledWith(undefined);
  });

  it("takes the accent of the account as the default", () => {
    const { element } = renderAppearancePart(ThemeSection, {
      accent: "#5b9cf6",
      accentResetValue: "#5b9cf6",
    });
    const selected = [...element.querySelectorAll<HTMLElement>("[data-accent-preset]")].filter(
      (swatch) => swatch.getAttribute("aria-pressed") === "true",
    );
    expect(selected.map(({ dataset }) => dataset["accentPreset"])).toEqual(["default"]);
    expect(selected[0]?.style.getPropertyValue("--settings-accent-swatch")).toBe("#5b9cf6");
  });
});

describe("theme import", () => {
  const field = (root: ParentNode) =>
    required<HTMLElementTagNameMap["cds-text-input"]>(root, "[data-custom-theme-import-input]");

  it("gates empty theme imports and exposes replace and clear actions", () => {
    const { element, props, update } = renderAppearancePart(ThemeSection);
    const custom = card(element, "custom");
    expect(custom.textContent?.trim()).toBe("Import");
    expect(custom.hasAttribute("aria-pressed")).toBe(false);
    custom.click();
    expect(props().onOpenCustomThemeImport).toHaveBeenCalledOnce();
    expect(props().setTheme).not.toHaveBeenCalled();

    update({ customThemeImportExpanded: true });
    const load = required<HTMLButtonElement>(element, "[data-custom-theme-import]");
    expect(load.textContent?.trim()).toBe("Import theme");
    expect(load.disabled).toBe(true);

    const source = "https://tweakcn.com/themes/cmlhfpjhw000004l4f4ax3m7z";
    update({
      hasCustomTheme: true,
      customThemeLabel: "Light Green",
      customThemeSourceUrl: source,
      customThemeImportUrl: source,
    });
    expect(custom.textContent?.trim()).toBe("Light Green");
    custom.click();
    expect(props().setTheme).toHaveBeenCalledWith("custom");
    button(element, "Replace Light Green").click();
    button(element, "Clear Light Green").click();
    expect(props().onImportCustomTheme).toHaveBeenCalledOnce();
    expect(props().onClearCustomTheme).toHaveBeenCalledOnce();
    enterText(field(element), "/r/themes/cmlhfpjhw000004l4f4ax3m7z");
    expect(props().onCustomThemeImportUrlChange).toHaveBeenCalledWith(
      "/r/themes/cmlhfpjhw000004l4f4ax3m7z",
    );

    const claw = required(card(element, "claw"), ".settings-theme-card__palette");
    update({ theme: "custom" });
    expect(custom.getAttribute("aria-pressed")).toBe("true");
    expect(card(element, "claw").getAttribute("aria-pressed")).toBe("false");
    expect(required(card(element, "claw"), ".settings-theme-card__palette")).toBe(claw);
    expect(custom.querySelector(".settings-theme-card__palette")).not.toBeNull();
    update({ theme: "claw" });
    expect(custom.querySelector(".settings-theme-card__icon")).not.toBeNull();
  });

  it.each([
    ["the configuration loads", { loading: true }],
    ["the configuration is missing", { configLoaded: false }],
  ])("waits while %s", (_name, state) => {
    const { element, update } = renderAppearancePart(ThemeSection, {
      customThemeImportExpanded: true,
      customThemeImportUrl: "amethyst-haze",
      ...state,
    });
    const load = required<HTMLButtonElement>(element, "[data-custom-theme-import]");
    expect(load.disabled).toBe(true);
    // Without a connection the theme stays in this browser.
    update({ connected: false });
    expect(load.disabled).toBe(false);
  });

  it("shows that it works, and then why it failed", async () => {
    const completion = Promise.withResolvers<void>();
    completion.promise.catch(() => undefined);
    const { element, props, update } = renderAppearancePart(ThemeSection, {
      customThemeImportExpanded: true,
      customThemeImportUrl: "amethyst-haze",
      onImportCustomTheme: vi.fn(() => completion.promise),
    });
    const load = required<HTMLButtonElement>(element, "[data-custom-theme-import]");
    load.click();
    update({ customThemeImportCompletion: completion.promise });
    expect(load.getAttribute("aria-busy")).toBe("true");
    expect(required(element, "app-theme-import").textContent).toContain("Importing…");
    load.click();
    expect(props().onImportCustomTheme).toHaveBeenCalledOnce();
    completion.reject(new Error("tweakcn did not answer"));
    const alert = await waitForSettled(() =>
      required(element, ".settings-theme-import__message[role='alert']"),
    );
    expect(alert.textContent).toContain("tweakcn did not answer");
    expect(load.getAttribute("aria-busy")).toBeNull();
    expect(load.disabled).toBe(false);
  });

  it("shows only messages about errors", () => {
    const { element, update } = renderAppearancePart(ThemeSection, {
      customThemeImportExpanded: true,
      customThemeImportMessage: { kind: "error", text: "Save or discard your changes first" },
    });
    expect(required(element, "app-theme-import").textContent).toContain("Save or discard");
    update({ customThemeImportMessage: { kind: "success", text: "Imported Haze" } });
    expect(required(element, "app-theme-import").textContent).not.toContain("Imported Haze");
  });

  it("focuses its field after the click that opens it, and not after it is gone", async () => {
    const frames = new Map<number, FrameRequestCallback>();
    let last = 0;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.set((last += 1), callback);
      return last;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => void frames.delete(id));
    onTestFinished(() => void vi.restoreAllMocks());
    const run = () => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((callback) => callback(0));
    };
    const { element, fixture, update } = renderAppearancePart(ThemeSection, {
      customThemeImportUrl: "amethyst-haze",
      onOpenCustomThemeImport: () => update({ customThemeImportExpanded: true }),
    });
    frames.clear();
    card(element, "custom").click();
    update({ textScale: 110 });
    await field(element).updateComplete;
    const focus = vi.spyOn(field(element), "focus");
    run();
    expect(focus).toHaveBeenCalledOnce();

    card(element, "custom").click();
    update({});
    expect(frames.size).toBeGreaterThan(0);
    fixture.destroy();
    run();
    expect(focus).toHaveBeenCalledOnce();
  });
});
