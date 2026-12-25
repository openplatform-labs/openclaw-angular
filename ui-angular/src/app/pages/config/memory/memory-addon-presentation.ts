/**
 * Replaces ui/src/pages/config/memory-addon-presentation.ts, which collects
 * extensions/<id>/control-ui.presentation.json with Vite's import.meta.glob.
 * memory-addon-presentation.spec.ts fails when the manifests change.
 */
export const memoryAddonPresentations = [
  {
    id: "active-memory",
    labelKey: "memoryPage.addons.activeMemory.title",
    knowledgeKey: "memoryPage.addons.activeMemory.knowledgeDescription",
  },
  {
    id: "memory-wiki",
    labelKey: "memoryPage.addons.memoryWiki.title",
    knowledgeKey: "memoryPage.addons.memoryWiki.knowledgeDescription",
  },
] as const;
