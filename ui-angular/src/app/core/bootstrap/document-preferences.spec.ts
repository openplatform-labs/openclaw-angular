import { CONTROL_UI_BOOTSTRAP_CONFIG_ATTRIBUTE } from "@openclaw-src/gateway/control-ui-bootstrap-contract.ts";
import { loadSettings, persistSessionToken } from "@ui/app/settings.ts";
import { resetServerUiPrefsSync } from "@ui/app/server-prefs.ts";
import { i18n } from "@ui/i18n/index.ts";
import { startApp } from "./testing/startup-app";

const URL = "/chat/main/dashboard/synthetic-dashboard";

beforeEach(() => {
  const locale = i18n.getLocale();
  resetServerUiPrefsSync();
  document.documentElement.setAttribute(
    CONTROL_UI_BOOTSTRAP_CONFIG_ATTRIBUTE,
    JSON.stringify({
      basePath: "",
      assistantName: "Synthetic assistant",
      assistantAvatar: "",
      preferences: {
        profileId: "synthetic-operator",
        config: { ui: { prefs: { themeMode: "dark", locale: "de" } } },
        entries: {
          "ui.theme": "claw",
          "ui.themeMode": "light",
          "ui.railShortcuts": ["route:sessions"],
        },
      },
    }),
  );
  return async () => {
    resetServerUiPrefsSync();
    document.documentElement.removeAttribute(CONTROL_UI_BOOTSTRAP_CONFIG_ATTRIBUTE);
    await i18n.setLocale(locale);
  };
});

it("shows the viewer's theme and language before the gateway answers", () => {
  const { runtime } = startApp(URL);
  expect(runtime.gateway.snapshot.phase).not.toBe("connected");
  expect(runtime.theme.settings).toMatchObject({
    theme: "claw",
    themeMode: "light",
    locale: "de",
    sidebarEntries: ["route:sessions"],
  });
  expect(document.documentElement.dataset["themeMode"]).toBe("light");
  expect(runtime.runtimeConfig.state.configSnapshot).toBeNull();
  expect(runtime.runtimeConfig.state.bootstrapConfig).toMatchObject({
    ui: { prefs: { locale: "de" } },
  });
});

it("ignores them for another saved identity", () => {
  const { runtime } = startApp(URL, {
    prepare: () => persistSessionToken(loadSettings().gatewayUrl, "synthetic-other-identity"),
  });
  expect(runtime.runtimeConfig.state.bootstrapConfig).toBeNull();
  expect(runtime.theme.settings.themeMode).not.toBe("light");
  expect(runtime.theme.settings.sidebarEntries).not.toEqual(["route:sessions"]);
});
