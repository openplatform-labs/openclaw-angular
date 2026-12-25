import { provideLocationMocks } from "@angular/common/testing";
import { createEnvironmentInjector, EnvironmentInjector, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router, UrlSerializer } from "@angular/router";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import type { EnvironmentsListResult } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { sourceConfigSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayHello,
} from "../../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../../../core/routing/base-path";
import { RawUrlSerializer } from "../../../../core/routing/raw-url-serializer";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import { ToastHostElement } from "../../../../core/toasts/toast-host.element";
import { CloudWorkerProfilesState } from "../cloud-worker-profiles-state.service";

/** Test support only. */
export type Catalog = NonNullable<EnvironmentsListResult["profiles"]>;
type Config = Record<string, unknown>;
type ConfigPatch = { raw: string; baseHash: string; note?: string; replacePaths?: string[] };

export const PAGE_METHODS = ["config.patch", "environments.list"];
export const PAGE_PATH = "/settings/cloud-workers";

export function machineProfile(machineClass = "standard", settings: Config = {}) {
  return { provider: "crabbox", settings: { provider: "aws", class: machineClass, ...settings } };
}

export function cloudConfig(profiles: Config, rest: Config = {}): Config {
  return { cloudWorkers: { profiles, ...rest } };
}

/** The gateway answered, but had not started the write. */
export function startRefusal(): GatewayRequestError {
  const refusal = new GatewayRequestError({
    code: "UNAVAILABLE",
    retryable: true,
    details: { reason: "request-start-timeout" },
    message: "Synthetic request did not start",
  });
  retainGatewayResponsePayload(refusal, undefined);
  return refusal;
}

function mergePatch(base: unknown, patch: unknown): unknown {
  if (!isRecord(patch)) {
    return patch;
  }
  const merged: Config = isRecord(base) ? { ...base } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete merged[key];
    } else {
      merged[key] = mergePatch(merged[key], value);
    }
  }
  return merged;
}

function readPatch(params: unknown): ConfigPatch {
  if (!isRecord(params) || typeof params.raw !== "string" || typeof params.baseHash !== "string") {
    throw new Error("Invalid config.patch parameters");
  }
  // SAFETY: the required fields were checked; the others are only compared.
  return params as ConfigPatch;
}

/** A gateway that stores the configuration and advertises a catalog. */
export function createCloudServer(initial: Config = {}) {
  const patches: ConfigPatch[] = [];
  const server = {
    config: initial,
    hash: "initial",
    /** Set when the running configuration differs from the saved one. */
    appliedHash: undefined as string | undefined,
    catalog: (): Catalog | Promise<Catalog> => [],
    read: undefined as (() => unknown) | undefined,
    patch: undefined as (() => unknown) | undefined,
    /** Answers the write of a settings draft, which goes out before a patch. */
    draftWrite: undefined as (() => unknown) | undefined,
    /** Answers a request before the defaults below; undefined leaves it to them. */
    respond: undefined as ((method: string, params: unknown) => unknown) | undefined,
    patches,
  };
  const request = vi.fn(async (method: string, params?: unknown, _options?: unknown) => {
    const response = await server.respond?.(method, params);
    if (response !== undefined) {
      return response;
    }
    switch (method) {
      case "config.get":
        return (
          server.read?.() ?? {
            ...sourceConfigSnapshot(server.config, server.hash),
            configRevisionHash: `resolved:${server.hash}`,
            appliedConfigHash: `resolved:${server.appliedHash ?? server.hash}`,
          }
        );
      case "environments.list":
        return { environments: [], profiles: await server.catalog() };
      case "config.patch": {
        const patch = readPatch(params);
        patches.push(patch);
        if (server.patch) {
          return server.patch();
        }
        const merged = mergePatch(server.config, JSON.parse(patch.raw));
        if (!isRecord(merged)) {
          throw new Error("Expected a configuration object");
        }
        server.config = merged;
        server.hash = `saved-${patches.length}`;
        return { ok: true, config: server.config, hash: server.hash };
      }
      default:
        if (method === "config.set" && server.draftWrite) {
          return server.draftWrite();
        }
        throw new Error(`Unexpected request ${method}`);
    }
  });
  return Object.assign(server, { request });
}

export type CloudServer = ReturnType<typeof createCloudServer>;

/** The services around the page, at its address. */
export async function prepareServices(
  server: CloudServer,
  { hello = gatewayHello(PAGE_METHODS), url = PAGE_PATH } = {},
) {
  const client = createTestGatewayClient(server.request);
  const source = createGatewayFixture({ client, hello, sessionKey: "main" });
  const connection = { gatewayUrl: "ws://gateway.example.test", token: "", password: "" };
  Object.assign(source.gateway, { connection });
  const runtimeConfig = createRuntimeConfigCapability(source.gateway);
  const confirm = vi.fn<DialogService["confirm"]>(async () => true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: "**", children: [] }]),
      provideLocationMocks(),
      { provide: UrlSerializer, useClass: RawUrlSerializer },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: APPLICATION_RUNTIME, useValue: { runtimeConfig } },
      { provide: DialogService, useValue: { confirm } },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  onTestFinished(() => runtimeConfig.dispose());
  return { client, connection, source, runtimeConfig, confirm, router, server };
}

/** Creates page state the way the page component does. */
export async function mountState<T>(
  type: Type<T>,
  server: CloudServer,
  options?: Parameters<typeof prepareServices>[1],
) {
  const services = await prepareServices(server, options);
  const injector = createEnvironmentInjector([type], TestBed.inject(EnvironmentInjector));
  const destroy = () => {
    if (!injector.destroyed) {
      injector.destroy();
    }
  };
  onTestFinished(destroy);
  const state = injector.get(type);
  TestBed.tick();
  return { ...services, state, destroy };
}

export async function mountProfiles(
  server: CloudServer,
  options?: Parameters<typeof mountState>[2],
) {
  const page = await mountState(CloudWorkerProfilesState, server, options);
  const { state } = page;
  const profile = (id: string) => {
    const found = state.profiles().find((candidate) => candidate.id === id);
    if (!found) {
      throw new Error(`Missing profile ${id}`);
    }
    return found;
  };
  return {
    ...page,
    profile,
    catalogCalls: () =>
      server.request.mock.calls.filter(([method]) => method === "environments.list"),
    edit: (id: string) => state.editProfile(profile(id)),
  };
}

export type MountedProfiles = Awaited<ReturnType<typeof mountProfiles>>;

export async function waitFor(assertion: () => void): Promise<void> {
  await vi.waitFor(() => {
    TestBed.tick();
    assertion();
  });
}

/** Lets settled requests reach the page, for checks that nothing changed. */
export async function settle(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  TestBed.tick();
}

/** Mounts and waits until the profiles may be changed. */
export async function mountReady(...args: Parameters<typeof mountProfiles>) {
  const page = await mountProfiles(...args);
  await waitFor(() => {
    if (!page.state.canManage()) {
      throw new Error("Profiles cannot be managed yet");
    }
  });
  return page;
}

/** The toast element of the page, so toasts of ui/src modules can be read. */
export function mountToasts(): ToastHostElement {
  // jsdom has no popover API.
  const popover = { showPopover: vi.fn(), hidePopover: vi.fn() };
  Object.assign(HTMLElement.prototype, popover);
  const host = new ToastHostElement();
  document.body.append(host);
  onTestFinished(() => {
    host.remove();
    Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
    Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
  });
  return host;
}
