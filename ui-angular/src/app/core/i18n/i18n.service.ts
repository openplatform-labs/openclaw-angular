import { computed, Injectable } from "@angular/core";
import { i18n, isSupportedLocale, SUPPORTED_LOCALES, type Locale } from "@ui/i18n/index.ts";
import { registerEnglishCatalog, getLocale, t } from "@ui/lib/reactive/i18n.ts";

export type TranslateParams = Record<string, string>;

/**
 * Signal access to the ui/src translations. `t` tracks the locale, lazily loaded namespaces
 * and English catalogs registered later, so templates and computeds stay current.
 */
@Injectable({ providedIn: "root" })
export class I18nService {
  readonly supportedLocales: readonly Locale[] = SUPPORTED_LOCALES;
  readonly locale = computed(() => getLocale());

  t(key: string, params?: TranslateParams): string {
    return t(key, params);
  }

  /** Makes a lazy ui/src/i18n/locales/en-*.ts namespace available. Safe to call repeatedly. */
  registerEnglish(register: () => void): void {
    registerEnglishCatalog(register);
  }

  async setLocale(locale: string): Promise<boolean> {
    if (!isSupportedLocale(locale)) {
      return false;
    }
    await i18n.setLocale(locale);
    return i18n.getLocale() === locale;
  }

  async useSystemLocale(): Promise<void> {
    await i18n.useSystemLocale();
  }

  /** Loads the active locale's namespaces for the English copy registered so far. */
  prepare(): Promise<void> {
    return i18n.prepareLocale();
  }
}
