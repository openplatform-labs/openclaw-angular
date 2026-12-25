import fs from "node:fs";
import path from "node:path";
import {
  loadControlUiStartupCatalog,
  loadControlUiSourceCatalog,
} from "../../../scripts/lib/control-ui-i18n-catalog.ts";
import {
  loadControlUiTranslationMemory,
  materializePreparedControlUiLocaleCatalog,
  prepareControlUiCatalogSource,
  setControlUiCatalogValue,
} from "../../../scripts/lib/control-ui-i18n-catalog-values.ts";
import { flattenTranslations } from "../../../scripts/lib/control-ui-i18n-sync-plan.ts";
import type { TranslationMap } from "../../../scripts/lib/control-ui-i18n-sync-plan.ts";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "../../../src/shared/control-ui-locale.ts";
import { ownTranslations } from "./own-translations.ts";

const OWN_CHUNK_BYTES = 12 * 1024;

type Partition = { base: TranslationMap; namespaces: Map<string, TranslationMap> };

function partition(catalog: TranslationMap, startupKeys: ReadonlySet<string>): Partition {
  const result: Partition = { base: {}, namespaces: new Map() };
  for (const [key, text] of flattenTranslations(catalog)) {
    const namespace = key.split(".", 1)[0] ?? key;
    let target = result.base;
    if (namespace === "configHints" || !startupKeys.has(key)) {
      target = result.namespaces.get(namespace) ?? {};
      result.namespaces.set(namespace, target);
    }
    setControlUiCatalogValue(target, key, text);
  }
  return result;
}

/**
 * Writes the modules that ui/config/control-ui-locales.ts serves virtually: a startup catalog
 * per locale with the remaining namespaces lazy. Small namespaces share one chunk.
 */
export function generateLocales(memoryRoot: string, outputRoot: string): void {
  const source = prepareControlUiCatalogSource(flattenTranslations(loadControlUiSourceCatalog()));
  const startupKeys = new Set(flattenTranslations(loadControlUiStartupCatalog()).keys());
  for (const locale of SUPPORTED_LOCALES) {
    if (locale === DEFAULT_LOCALE) {
      continue;
    }
    const memory = loadControlUiTranslationMemory(path.join(memoryRoot, `${locale}.tm.jsonl`));
    if (memory.size === 0) {
      throw new Error(`Control UI ${locale} translation memory is missing or empty`);
    }
    const catalog = materializePreparedControlUiLocaleCatalog(source, memory);
    for (const [key, text] of ownTranslations(locale)) {
      setControlUiCatalogValue(catalog, key, text);
    }
    const { base, namespaces } = partition(catalog, startupKeys);
    const directory = path.join(outputRoot, locale);
    fs.rmSync(directory, { recursive: true, force: true });
    fs.mkdirSync(directory, { recursive: true });
    const shared: Record<string, TranslationMap> = {};
    const loaders: string[] = [];
    for (const [namespace, catalog] of namespaces) {
      const text = JSON.stringify(catalog);
      const key = JSON.stringify(namespace);
      if (Buffer.byteLength(text) > OWN_CHUNK_BYTES) {
        fs.writeFileSync(path.join(directory, `${namespace}.js`), `export default ${text};\n`);
        loaders.push(`${key}: () => import("./${locale}/${namespace}.js")`);
      } else {
        shared[namespace] = catalog;
        loaders.push(
          `${key}: () => import("./${locale}/_shared.js").then((m) => ({ default: m.default[${key}] }))`,
        );
      }
    }
    fs.writeFileSync(
      path.join(directory, "_shared.js"),
      `export default ${JSON.stringify(shared)};\n`,
    );
    fs.writeFileSync(
      path.join(outputRoot, `${locale}.js`),
      `import { createLazyLocaleCatalog } from "@ui/i18n/lib/lazy-catalog.ts";
export default createLazyLocaleCatalog(${JSON.stringify(base)}, {
  ${loaders.join(",\n  ")},
});
`,
    );
  }
}
