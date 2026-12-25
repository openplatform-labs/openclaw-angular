import { effect, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { mount } from "../../../features/github-connections/testing/view-queries";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import {
  createPageFixture,
  eventually,
  settle,
  type Handlers,
} from "../../agents/state/testing/page-fixture";
import { MODEL_SETUP_PANEL } from "../setup/model-setup-mount";
import type { ModelProvidersView } from "../state/default-models";
import { createModelProvidersPageState } from "../state/model-providers-page-state";
import { loadModelProvidersRouteData } from "../state/route";
import { ProvidersBody } from "../view/providers-body";

export { eventually, settle } from "../../agents/state/testing/page-fixture";

export const METHODS = [
  "models.list",
  "models.authStatus",
  "models.probe",
  "models.authSetApiKey",
  "models.authLogout",
  "models.authLogin",
  "models.authProfileRename",
  "models.authOrderSet",
  "usage.status",
  "wizard.start",
  "wizard.next",
  "wizard.cancel",
  "wizard.status",
  "acpx.agents.list",
  "openclaw.setup.runtime.start",
];

export const HANDLERS: Handlers = {
  "models.authStatus": () => ({
    ts: 1,
    providers: [
      {
        provider: "openai",
        displayName: "OpenAI",
        status: "ok",
        profiles: [
          { profileId: "openai:one", type: "oauth", status: "ok", logoutSupported: true },
          { profileId: "openai:two", type: "oauth", status: "ok", renameSupported: true },
        ],
      },
    ],
    providerCapabilities: [
      {
        provider: "example",
        apiKeySupported: true,
        loginOptions: [
          { id: "example-secret", brandId: "example", label: "Example API key", kind: "secret" },
        ],
      },
      { provider: "openai", apiKeySupported: true, quickApiKeySetup: true },
    ],
  }),
  "models.list": () => ({
    models: [{ id: "cedar", provider: "openai", name: "Cedar", available: true }],
  }),
  "usage.status": () => ({ updatedAt: 1, providers: [] }),
  "acpx.agents.list": () => ({ agents: [] }),
};

export type Adjust = (view: ModelProvidersView) => ModelProvidersView;

/** Replaces parts of what the state gives to the views. */
export const withView =
  (patch: Partial<ModelProvidersView>): Adjust =>
  (view) => ({ ...view, ...patch });

/** Test support only. What the page shows below its title, with the real state behind it. */
export async function openBody(
  options: {
    search?: string;
    firstRun?: boolean;
    config?: Record<string, unknown>;
    handlers?: Handlers;
    methods?: readonly string[];
    scopes?: readonly string[];
    adjust?: Adjust;
    setupPanel?: LazyComponent<unknown>;
    /** False: the first read of the page is still on its way. */
    loaded?: boolean;
    component?: Type<ProvidersBody>;
  } = {},
) {
  let context: ApplicationContext | undefined;
  const navigate = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideUiDialogs(),
      {
        provide: NavigationService,
        useValue: {
          basePath: "",
          href: (routeId: string) => `/${routeId}`,
          location: signal({ pathname: "/settings/model-providers", search: "", hash: "" }),
          navigate,
        },
      },
      { provide: APPLICATION_CONTEXT, useFactory: () => context },
      { provide: APPLICATION_RUNTIME, useFactory: () => context },
      ...(options.setupPanel ? [{ provide: MODEL_SETUP_PANEL, useValue: options.setupPanel }] : []),
    ],
  });
  const { search = "", loaded = true, firstRun = false } = options;
  const gateway = await createPageFixture({
    path: `/settings/model-providers${search}`,
    methods: options.methods ?? METHODS,
    handlers: { ...HANDLERS, ...options.handlers },
    ...(options.scopes ? { scopes: options.scopes } : {}),
    ...(options.config ? { config: options.config } : {}),
  });
  context = gateway.context;
  onTestFinished(() => gateway.dispose());
  const { value: page, close } = gateway.open(() =>
    createModelProvidersPageState(gateway.context, { firstRun }),
  );
  if (loaded) {
    const data = await loadModelProvidersRouteData(gateway.context, {
      location: { pathname: "/settings/model-providers", search, hash: "" },
      signal: new AbortController().signal,
      shouldRun: () => true,
    });
    page.setRoute(data, false);
    await eventually(() => {
      if (!page.view().providerDetailsReady) {
        throw new Error("The accounts are not there yet");
      }
    });
  } else {
    page.setRoute(undefined, true);
  }

  const adjust = signal<Adjust>(options.adjust ?? ((view) => view));
  const read = () => adjust()(page.view());
  const view = mount(options.component ?? ProvidersBody, { page, view: read() });
  const { value: updates } = gateway.open(() =>
    effect(() => view.fixture.componentRef.setInput("view", read())),
  );
  onTestFinished(() => updates.destroy());
  await settle();
  return {
    ...view,
    gateway,
    navigate,
    page,
    close,
    adjust: (next: Adjust) => {
      adjust.set(next);
      TestBed.tick();
    },
    provider: (id: string) => view.get(`[data-provider-id="${id}"]`),
    summary: (id: string) =>
      view.get<HTMLButtonElement>(`[data-provider-id="${id}"] button.provider-row__summary`),
  };
}

export type OpenBody = Awaited<ReturnType<typeof openBody>>;
