import { computed, type Signal } from "@angular/core";
import { BUILTIN_THEMES } from "@openclaw/gateway-protocol/theme-builtins";
import { UI_APPEARANCE_DEFAULTS } from "@ui/app/settings.ts";
import type { ThemeName } from "@ui/app/theme.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ConfigPageProps } from "../appearance-preferences/config-props";

registerEnglishCatalog(registerSettingsEnglish);

export type ThemeOption = {
  readonly id: ThemeName;
  readonly label: string;
  readonly description: string;
};

type ThemeProps = Pick<
  ConfigPageProps,
  "customThemeLabel" | "hasCustomTheme" | "theme" | "themeCatalog"
>;

/** The themes to choose from, and which of them is shown. */
export function createThemeSelection(props: Signal<ThemeProps>) {
  const importedName = computed(() => {
    const { customThemeLabel, hasCustomTheme } = props();
    return hasCustomTheme && customThemeLabel
      ? customThemeLabel
      : t("configView.appearance.customTheme");
  });
  const options = computed((): ThemeOption[] => {
    const { hasCustomTheme, themeCatalog } = props();
    const themes = themeCatalog?.themes.length ? themeCatalog.themes : BUILTIN_THEMES;
    return [
      ...themes.map((theme) =>
        theme.source === "builtin"
          ? {
              id: theme.id,
              label: t(`configView.themes.${theme.id}.label`),
              description: t(`configView.themes.${theme.id}.description`),
            }
          : { id: theme.id, label: theme.name, description: theme.description },
      ),
      hasCustomTheme
        ? {
            id: "custom",
            label: importedName(),
            description: t("configView.appearance.importedFrom", { name: importedName() }),
          }
        : {
            id: "custom",
            label: t("configView.appearance.import"),
            description: t("configView.appearance.importHint"),
          },
    ];
  });
  const selected = computed(() => options().find(({ id }) => id === props().theme));
  /** A theme of a plugin that is not there. The interface shows the default one instead. */
  const unavailable = computed(() => {
    const { theme, themeCatalog } = props();
    return (
      themeCatalog?.unavailableId === theme ||
      (theme.includes("/") && Boolean(themeCatalog?.themes.length) && !selected())
    );
  });
  return {
    importedName,
    options,
    unavailable,
    checked: computed(() => (unavailable() ? UI_APPEARANCE_DEFAULTS.theme : props().theme)),
    /** The theme whose name and type faces the page speaks about. */
    presented: computed((): Pick<ThemeOption, "id" | "label"> => {
      return (
        selected() ?? {
          id: UI_APPEARANCE_DEFAULTS.theme,
          label: t("configView.themes.claw.label"),
        }
      );
    }),
  };
}
