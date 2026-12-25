// Puts the stored theme on <html> before the application starts, so the first paint already has the
// right colours. Classic script without imports; the application's theme store takes over later.
//
// It reads what ui/index.html reads: the settings that the theme store keeps in localStorage. Themes
// that need the gateway (imported or from a plugin) start in the default theme of the same mode.
(() => {
  const root = document.documentElement;
  if (root.dataset.themeId) {
    return;
  }

  const BUILT_IN = [
    "knot",
    "dash",
    "absolutely",
    "tide",
    "beacon",
    "phosphor",
    "crt",
    "manuscript",
    "rose",
    "miami",
  ];
  const LEGACY = {
    __proto__: null,
    dark: ["claw", "dark"],
    light: ["claw", "light"],
    openknot: ["knot", "dark"],
    fieldmanual: ["dash", "dark"],
    clawdash: ["dash", "light"],
  };

  const scriptUrl = document.currentScript?.src || document.baseURI;
  const assets = new URL(".", scriptUrl);
  const basePath = (
    root.dataset.openclawControlUiBasePath ?? assets.pathname.replace(/\/+$/u, "")
  ).replace(/\/+$/u, "");

  const native = window.__OPENCLAW_NATIVE_EMBED__;
  const isNativeIos =
    native?.platform === "ios" && ["phone", "pad"].includes(native.formFactor ?? "");

  const readSettings = () => {
    try {
      const scope = location.origin.replace("http", "ws") + basePath;
      const read = (key) =>
        JSON.parse(localStorage.getItem(`openclaw.control.settings.v1:${key}`) ?? "null");
      const gateway = localStorage.getItem(`openclaw.control.currentGateway.v1:${scope}`);
      if (gateway) {
        const url = new URL(gateway, location.href);
        const settings = read(url.origin + url.pathname.replace(/\/+$/u, ""));
        if (settings) {
          return settings;
        }
      }
      return read(scope) ?? {};
    } catch {
      return {}; // Storage may be blocked or damaged: start with the defaults.
    }
  };

  const settings = isNativeIos ? {} : readSettings();
  const [legacyTheme, legacyMode] = LEGACY[settings.theme] ?? [];
  const theme = BUILT_IN.includes(settings.theme) ? settings.theme : (legacyTheme ?? "claw");
  const wanted = settings.themeMode ?? legacyMode;
  const system = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  const mode = wanted === "light" || wanted === "dark" ? wanted : system;

  const family = theme === "knot" ? "openknot" : theme;
  root.dataset.theme = theme === "claw" ? mode : `${family}${mode === "light" ? "-light" : ""}`;
  root.dataset.themeMode = mode;
  root.dataset.themeResolved = mode;
  root.classList.toggle("openclaw-native-ios", isNativeIos);

  if ([90, 110, 125, 140].includes(settings.textScale)) {
    root.style.setProperty("--control-ui-text-scale", String(settings.textScale / 100));
  }

  const palette = isNativeIos ? "native-ios" : theme;
  if (palette !== "claw") {
    // Same id as in the theme store, which then waits for this link instead of adding its own.
    const link = document.createElement("link");
    link.id = `openclaw-theme-palette-${palette}`;
    link.rel = "stylesheet";
    link.setAttribute("blocking", "render");
    link.href = new URL(`themes/${palette}.css`, assets).href;
    link.addEventListener("error", () => link.remove(), { once: true });
    document.head.append(link);
  }
})();
