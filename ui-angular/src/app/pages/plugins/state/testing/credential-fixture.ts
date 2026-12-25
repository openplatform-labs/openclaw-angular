import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PluginCredentialInspection } from "@openclaw/gateway-protocol";
import { REDACTED_SENTINEL } from "@ui/lib/config-form-utils.ts";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import type { GatewayConnectionScope } from "@ui/lib/gateway-connection-lifecycle.ts";
import { expect, vi } from "vitest";
import { gatewayClient } from "../../../../core/adapters/testing/gateway-fixture";
import type { PluginCredentialEditorProps } from "../settings-types";

export const credentialPath = ["plugins", "entries", "example", "config", "key"];
type Context = PluginCredentialEditorProps["context"];

export const savedReference = (
  id = "ORIGINAL_KEY",
  provider = "default",
): PluginCredentialInspection => ({
  kind: "reference",
  ref: { source: "env", provider, id },
  unresolved: false,
});

/** Test support only. A credential as the page gives it to its editor, and its gateway. */
export function createCredential(credential: PluginCredentialInspection = { kind: "literal" }) {
  let baseHash = "h1";
  const inspect = vi.fn(async (params: unknown): Promise<unknown> => {
    // SAFETY: the editor sends these parameters, which the tests check.
    const { reveal } = params as { reveal?: boolean };
    return {
      baseHash,
      credential:
        reveal && credential.kind === "literal"
          ? { kind: "literal", value: "stored-secret" }
          : credential,
    };
  });
  const client = gatewayClient((method, params) => {
    expect(method).toBe("plugins.credentials.inspect");
    return inspect(params);
  });
  let epoch = 1;
  let connected = true;
  let scope: GatewayConnectionScope = { client, epoch };
  const gateway: Context["gateway"] = {
    client,
    get epoch() {
      return epoch;
    },
    get connected() {
      return connected;
    },
    capture: () => (connected ? scope : null),
    isCurrent: (candidate) => candidate === scope,
  };
  let lifetime = Promise.withResolvers<void>();
  const onCommit = vi.fn<Context["onCommit"]>(async () => true);
  const onDiscard = vi.fn<Context["onDiscard"]>(async () => true);
  const props = signal<PluginCredentialEditorProps>({
    field: {
      path: credentialPath,
      value:
        credential.kind === "literal"
          ? REDACTED_SENTINEL
          : credential.kind === "reference"
            ? credential.ref
            : undefined,
      disabled: false,
    },
    descriptor: {
      path: credentialPath,
      label: "Example API key",
      envVars: ["EXAMPLE_KEY"],
    },
    context: {
      pluginId: "example",
      baseHash,
      gateway,
      canInspect: true,
      configState: createInitialConfigState(),
      getPresentationLifetime: () => lifetime.promise,
      onCommit,
      onDiscard,
    },
  });
  const update = (
    context: Partial<Context> = {},
    field: Partial<PluginCredentialEditorProps["field"]> = {},
  ) => {
    props.update((current) => ({
      ...current,
      field: { ...current.field, ...field },
      context: { ...current.context, ...context },
    }));
    TestBed.tick();
  };
  return {
    props,
    inspect,
    onCommit,
    onDiscard,
    update,
    setHash(next: string) {
      baseHash = next;
      update({ baseHash: next });
    },
    reconnect() {
      lifetime.resolve();
      lifetime = Promise.withResolvers<void>();
      epoch += 1;
      connected = false;
      update();
      scope = { client, epoch };
      connected = true;
      epoch += 1;
      scope = { client, epoch };
      update();
    },
  };
}
