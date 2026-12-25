import { type ComponentRef, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ConfigPatchOptions } from "@ui/lib/config/config-gateway-operations.ts";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import type { ConfirmDialogOptions } from "../../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import { installDialogDom } from "../../../../shared/dialogs/testing/dialog-dom";
import { typeInto } from "../../../../shared/model/testing/carbon-fields";
import { flush, installDialogs } from "../../../agents/state/testing/page-root";
import { buttonNamed, found, press, switchIn, textOf } from "../../security/testing/settings-rows";
import { McpServersCard } from "../mcp-servers-card";

/** Test support only. */
export const configWith = (servers: Record<string, unknown>) => ({ mcp: { servers } });

type PatchBuilder = Parameters<RuntimeConfigCapability["patchFromSnapshot"]>[0];

function createRuntimeConfig(config: Record<string, unknown>) {
  const ensureLoaded = vi.fn<() => Promise<void>>(async () => undefined);
  const patch = vi.fn<(options: ConfigPatchOptions) => Promise<boolean>>(async () => true);
  const state = {
    configSnapshot: { sourceConfig: config, hash: "base" },
    lastError: null as string | null,
  };
  const runtimeConfig = {
    state,
    ensureLoaded,
    async patchFromSnapshot(build: PatchBuilder) {
      const built = build(config);
      if ("error" in built) {
        state.lastError = built.error;
        return false;
      }
      return patch(built.options);
    },
    subscribe: () => () => undefined,
  } as unknown as RuntimeConfigCapability;
  return { runtimeConfig, state, ensureLoaded, patch };
}

export type Request = (method: string, params?: unknown, options?: object) => Promise<unknown>;

export type CardOptions = {
  readonly servers?: Record<string, unknown>;
  readonly request?: Request;
  readonly admin?: boolean;
  readonly methods?: string[];
  readonly runtimeConfig?: RuntimeConfigCapability;
  readonly initialLoad?: Promise<void>;
};

export const clientOf = (request: Request) => ({ request }) as unknown as GatewayBrowserClient;

export function renderCard(options: CardOptions = {}) {
  const dom = installDialogDom();
  const confirm = vi.fn<(options: ConfirmDialogOptions) => Promise<boolean>>(async () => true);
  const harness = createRuntimeConfig(configWith(options.servers ?? {}));
  if (options.initialLoad) harness.ensureLoaded.mockReturnValueOnce(options.initialLoad);
  const connection = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: options.request ? clientOf(options.request) : null,
      phase: "connected",
      assistantAgentId: "main",
      sessionKey: "main",
      hello: gatewayHelloForMethods(
        options.methods ?? [],
        options.admin === false ? ["operator.read"] : ["operator.read", "operator.admin"],
      ),
    }),
  );
  const { gateway } = connection;
  const context = {
    gateway,
    agentSelection: createAgentSelectionCapability(gateway, {
      state: { agentsList: null },
      subscribe: () => () => undefined,
    }),
    runtimeConfig: options.runtimeConfig ?? harness.runtimeConfig,
    basePath: "",
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_RUNTIME, useFactory: () => inject(APPLICATION_CONTEXT) },
    ],
  });
  installDialogs({ confirm });
  const fixture = TestBed.createComponent(McpServersCard);
  const component: ComponentRef<McpServersCard> = fixture.componentRef;
  const card: HTMLElement = fixture.nativeElement;
  document.body.append(card);
  onTestFinished(() => {
    fixture.destroy();
    dom.restore();
  });
  flush();
  return { card, component, context, connection, confirm, harness, fixture };
}

export const row = (card: Element, name: string) =>
  found(card.querySelector<HTMLElement>(`[data-mcp-name="${name}"]`), `server ${name}`);

export const summary = (card: Element, name: string) =>
  found(row(card, name).querySelector<HTMLElement>(".mcp-server-row__summary"), `summary ${name}`);

export const openServer = (card: Element, name: string) => press(summary(card, name));

export const serverSwitch = (card: Element, name: string) => switchIn(row(card, name));

export const isSaving = (card: Element, name: string) =>
  row(card, name).querySelector("app-switch")?.getAttribute("aria-busy") === "true";

export const statusOf = (card: Element, name: string) =>
  textOf(row(card, name).querySelector(".mcp-server-row__status"));

export const alertText = (root: ParentNode) => textOf(root.querySelector('[role="alert"]'));

/** The text for screen readers after something worked. */
export const announced = (card: Element) =>
  textOf(card.querySelector('.settings-section > [role="status"]'));

export const fieldNamed = (name: string) =>
  found(
    document.querySelector<HTMLElementTagNameMap["cds-text-input"]>(
      `.mcp-server-form cds-text-input[name="mcp-${name}"]`,
    ),
    `field ${name}`,
  );

export async function submitServer(
  card: HTMLElement,
  name: string,
  target: string,
  transport = "streamable-http",
): Promise<void> {
  press(buttonNamed(card, "Add server"));
  const form = found(document.querySelector<HTMLElement>(".mcp-server-form"), "form");
  await Promise.all(
    [...form.querySelectorAll("cds-text-input")].map((field) => field.updateComplete),
  );
  typeInto(fieldNamed("name"), name);
  typeInto(fieldNamed("target"), target);
  const group = found(form.querySelector("cds-radio-button-group"), "connection types");
  group.value = transport;
  group.dispatchEvent(
    new CustomEvent("cds-radio-button-group-changed", {
      bubbles: true,
      composed: true,
      detail: { value: transport },
    }),
  );
  flush();
  press(buttonNamed(form, "Add server"));
}
