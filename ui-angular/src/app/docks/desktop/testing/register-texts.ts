import { registerDesktopEnglish } from "@ui/i18n/locales/en-desktop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";

// Test support only: the panel does this for its views.
registerEnglishCatalog(registerDesktopEnglish);
