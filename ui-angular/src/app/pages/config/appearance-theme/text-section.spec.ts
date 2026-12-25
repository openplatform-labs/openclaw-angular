import { BUILTIN_THEMES } from "@openclaw/gateway-protocol/theme";
import { i18n } from "@ui/i18n/index.ts";
import {
  button,
  choose,
  enterText,
  openPicker,
  renderAppearancePart,
  required,
} from "../appearance-preferences/testing/appearance-fixture";
import { TextSection } from "./text-section";

it("identifies profile-owned typography", () => {
  const { element } = renderAppearancePart(TextSection, { fontUiProvenance: "profile" });
  const scope = required(element, "#settings-appearance-typography .settings-section__scope");
  expect(scope.textContent).toContain("Saved to your profile");
});

it("states the browser-local locale once for the group", () => {
  const { element } = renderAppearancePart(TextSection, {
    localeOverride: "fr",
    localeOverridden: true,
    localeProvenance: "device-local",
  });
  const scope = required(element, "#settings-appearance-typography .settings-section__scope");
  expect(scope.textContent?.trim()).toBe("Stored in this browser only.");
});

it("localizes unnamed themes and the system typeface inside the default option", () => {
  const original = i18n.t.bind(i18n);
  const translate = vi.spyOn(i18n, "t").mockImplementation((key, params) => {
    if (key === "configView.appearance.customTheme") return "Localized unnamed theme";
    if (key === "configView.appearance.fonts.system") return "Localized system font";
    return original(key, params);
  });
  onTestFinished(() => translate.mockRestore());
  const { row } = renderAppearancePart(TextSection, {
    theme: "custom",
    hasCustomTheme: true,
    customThemeLabel: "",
  });
  expect(openPicker(row("local.fontUi"))[0]?.textContent).toContain("Localized unnamed theme");
  expect(translate).toHaveBeenCalledWith("configView.appearance.fonts.themeFace", {
    theme: "Localized unnamed theme",
    face: "Localized system font",
  });
});

it("speaks about Claw when the theme is not available", () => {
  const { element, row } = renderAppearancePart(TextSection, {
    theme: "space-pack/xenovessel",
    themeCatalog: { themes: [...BUILTIN_THEMES], error: null },
  });
  for (const setting of ["local.fontUi", "local.fontChat"]) {
    expect(openPicker(row(setting))[0]?.textContent).toContain("Claw · Instrument Sans");
  }
  expect(element.querySelector("#settings-font-ui")).not.toBeNull();
  expect(element.querySelector("#settings-font-chat")).not.toBeNull();
});

it("chooses type faces and goes back to those of the theme", () => {
  const { props, row, update } = renderAppearancePart(TextSection);
  choose(row("local.fontUi"), "geist");
  expect(props().setFontUi).toHaveBeenLastCalledWith("geist");
  update({ fontChat: "lora" });
  choose(row("local.fontChat"), "theme");
  expect(props().setFontChat).toHaveBeenLastCalledWith(undefined);
});

it("stores the size of the text", async () => {
  const { props, row, settled } = renderAppearancePart(TextSection);
  await settled();
  required(row("local.textScale"), 'cds-radio-button[value="125"]').click();
  expect(props().setTextScale).toHaveBeenCalledExactlyOnceWith(125);
});

it("keeps a terminal font that is being typed, checks it and resets it", () => {
  const { props, row, update } = renderAppearancePart(TextSection);
  const terminal = row("local.terminalFontFamily");
  const field = required<HTMLElementTagNameMap["cds-text-input"]>(terminal, "cds-text-input");
  enterText(field, "Iosevka", false);
  update({ textScale: 110 });
  expect(field.value).toBe("Iosevka");
  enterText(field, "Bad; font");
  expect(props().setTerminalFontFamily).not.toHaveBeenCalled();
  expect(required(terminal, '[role="alert"]').textContent).not.toBe("");
  enterText(field, " Menlo ");
  expect(props().setTerminalFontFamily).toHaveBeenLastCalledWith("Menlo");
  update({ terminalFontFamily: "Menlo" });
  button(terminal, i18n.t("configView.appearance.fonts.terminalReset")).click();
  expect(props().setTerminalFontFamily).toHaveBeenLastCalledWith(undefined);
});
