export type SessionSourcePresentation = {
  pluginId: string;
  plugin: string;
  icon: string;
  key: string;
  labelKey: string;
  order: number;
};

/**
 * Replaces ui/src/pages/config/session-source-presentation.ts, which collects
 * extensions/<id>/control-ui.session-source.json with Vite's import.meta.glob.
 * session-source-presentation.spec.ts fails when the manifests change.
 */
export const sessionSourcePresentations: SessionSourcePresentation[] = [
  {
    pluginId: "anthropic",
    plugin: "Anthropic",
    icon: "claude",
    key: "sessionCatalog",
    labelKey: "configView.sessionSources.claude",
    order: 10,
  },
  {
    pluginId: "codex",
    plugin: "Codex",
    icon: "codex",
    key: "sessionCatalog",
    labelKey: "configView.sessionSources.codex",
    order: 20,
  },
  {
    pluginId: "opencode",
    plugin: "OpenCode",
    icon: "opencode",
    key: "sessionCatalog",
    labelKey: "configView.sessionSources.opencode",
    order: 30,
  },
  {
    pluginId: "acpx",
    plugin: "ACPX",
    icon: "pi",
    key: "piSessionCatalog",
    labelKey: "configView.sessionSources.pi",
    order: 40,
  },
];
