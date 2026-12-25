import type { PluginCredentialDescriptor } from "@openclaw/gateway-protocol";
import type { ConfigLeafField } from "@ui/components/config-form.leaf-fields.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import type { ConfigFieldFailureReporter } from "@ui/lib/config/config-gateway-operations.ts";
import type { RuntimeConfigState } from "@ui/lib/config/config-state-model.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";

export type PluginSettingsTab = "installed" | "advanced";

export type PluginSettingsField = ConfigLeafField & { effectiveValue?: unknown };

export type PluginCredentialEditorContext = {
  pluginId: string;
  baseHash: string | null;
  gateway: Pick<GatewayPageBinding, "capture" | "isCurrent" | "epoch" | "connected" | "client">;
  canInspect: boolean;
  configState: Readonly<RuntimeConfigState>;
  getPresentationLifetime: () => Promise<void>;
  onCommit: (
    path: Array<string | number>,
    value: unknown,
    reportFailure: ConfigFieldFailureReporter,
  ) => Promise<boolean>;
  onDiscard: (reportFailure: ConfigFieldFailureReporter) => Promise<boolean>;
};
type CredentialField = Pick<ConfigNodeRenderParams, "path" | "value" | "disabled"> & {
  descriptionId?: string;
};

export type PluginCredentialEditorProps = {
  field: CredentialField;
  descriptor: PluginCredentialDescriptor;
  context: PluginCredentialEditorContext;
};
