import activeMemory from "@ui/../../extensions/active-memory/control-ui.presentation.json";
import memoryWiki from "@ui/../../extensions/memory-wiki/control-ui.presentation.json";
import { t } from "@ui/i18n/index.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { memoryAddonPresentations } from "./memory-addon-presentation";

const manifests = [activeMemory, memoryWiki].toSorted(
  (left, right) => left.memoryAddon.order - right.memoryAddon.order,
);

it("matches the manifests the plugins ship, in their order", () => {
  expect(memoryAddonPresentations.map(({ id, labelKey }) => ({ id, labelKey }))).toEqual(
    manifests.map(({ pluginId, memoryAddon }) => ({
      id: pluginId,
      labelKey: memoryAddon.labelKey,
    })),
  );
});

it("has the English label of every manifest", () => {
  registerSettingsEnglish();
  expect(memoryAddonPresentations.map(({ labelKey }) => t(labelKey))).toEqual(
    manifests.map(({ memoryAddon }) => memoryAddon.label),
  );
  for (const { knowledgeKey } of memoryAddonPresentations) {
    expect(t(knowledgeKey)).not.toBe(knowledgeKey);
  }
});
