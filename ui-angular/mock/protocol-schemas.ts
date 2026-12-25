import type { Plugin } from "esbuild";
import type { TSchema } from "typebox";
import { Errors } from "typebox/value";
import { bundleSource } from "./source-bundle.ts";

/** Methods whose result schema has another name than the method. */
const resultNames: Record<string, string> = {
  "exec.approvals.get": "ExecApprovalsSnapshotSchema",
  "exec.approvals.set": "ExecApprovalsSnapshotSchema",
  "openclaw.setup.options": "SystemAgentSetupDetectResultSchema",
  "secrets.store.allowedHosts": "SecretsStoreMutationResultSchema",
  "secrets.store.delete": "SecretsStoreMutationResultSchema",
  "secrets.store.set": "SecretsStoreMutationResultSchema",
  "sessions.storage.run": "SessionsStorageStatusResultSchema",
  "templates.add.plan": "TemplateLifecyclePlanResultSchema",
  "users.authConnect.answer": "UsersAuthConnectStatusResultSchema",
  "users.authConnect.cancel": "UsersAuthConnectStatusResultSchema",
};

type Schemas = Record<string, TSchema>;

/** Some schema modules also export fast validators that only a build of the repository creates. */
const withoutCompiledValidators: Plugin = {
  name: "without-compiled-validators",
  setup(builder) {
    const namespace = "compiled-validators";
    builder.onResolve({ filter: /\/compiled\/protocol\.generated\// }, (args) => ({
      path: args.path,
      namespace,
    }));
    builder.onLoad({ filter: /.*/, namespace }, () => ({ contents: "module.exports = {};" }));
  },
};

/** The schemas of packages/gateway-protocol. Some are only in its registry. */
export async function loadProtocolSchemas(): Promise<Schemas> {
  const { ProtocolSchemas, ...exported } = await import(
    await bundleSource("packages/gateway-protocol/src/schema.ts", "protocol-schemas.mjs", [
      withoutCompiledValidators,
    ])
  );
  const schemas: Schemas = {};
  for (const [name, schema] of Object.entries<TSchema>(ProtocolSchemas)) {
    schemas[`${name}Schema`] = schema;
  }
  return Object.assign(schemas, exported);
}

/** Finds "users.github.status" as UsersGitHubStatusResultSchema, and names of older areas. */
function schemaOf(schemas: Schemas, method: string, suffix: string): TSchema | undefined {
  const name = method
    .replace(/^openclaw\.setup\./u, "systemAgent.setup.")
    .replace(/^push\.web\./u, "webPush.")
    .replace(/^conversations\./u, "conversation.")
    .replaceAll(".", "")
    .concat(suffix)
    .toLowerCase();
  return Object.entries(schemas).find(([key]) => key.toLowerCase() === name)?.[1];
}

export const paramsSchema = (schemas: Schemas, method: string): TSchema | undefined =>
  schemaOf(schemas, method, "ParamsSchema");

export const resultSchema = (schemas: Schemas, method: string): TSchema | undefined => {
  const name = resultNames[method];
  return name ? schemas[name] : schemaOf(schemas, method, "ResultSchema");
};

/** What is wrong with a value. A client reads JSON, so an undefined property counts as absent. */
export function problems(schema: TSchema, value: unknown): string[] {
  const received: unknown = JSON.parse(JSON.stringify(value ?? null));
  return Errors(schema, received).map(
    (error) => `${error.instancePath || "/"} ${error.message}`,
  );
}
