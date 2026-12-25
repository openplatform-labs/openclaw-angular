import { LanguageRow } from "./language-row";
import { choose, openPicker, renderAppearancePart, required } from "./testing/appearance-fixture";

it("labels a regional system locale", () => {
  const { element } = renderAppearancePart(LanguageRow, { systemLocale: "pt-BR" });
  const [system] = openPicker(required(element, "#settings-language"));
  expect(system?.dataset["value"]).toBe("system");
  expect(system?.textContent).toContain("System (Português (Brazilian Portuguese))");
});

it("shows the chosen language and goes back to that of the system", () => {
  const { element, props } = renderAppearancePart(LanguageRow, { localeOverride: "fr" });
  const row = required(element, "#settings-language");
  const french = openPicker(row).find(({ dataset }) => dataset["value"] === "fr");
  expect(french?.getAttribute("aria-selected")).toBe("true");
  choose(row, "de");
  expect(props().onLocaleChange).toHaveBeenLastCalledWith("de");
  choose(row, "system");
  expect(props().onLocaleChange).toHaveBeenLastCalledWith(undefined);
});
