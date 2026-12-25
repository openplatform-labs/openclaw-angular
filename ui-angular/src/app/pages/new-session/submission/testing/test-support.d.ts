/** Fixtures of the ui/src tests that the specs of New Session use. They have no declarations. */
declare module "@ui/pages/new-session/location.test-support.ts" {
  import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
  export function createNewSessionRouteData(agentId?: string): NewSessionRouteData;
}

declare module "@ui/pages/chat/chat-application-context.test-support.ts" {
  import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
  import type { ApplicationContext } from "@ui/app/context.ts";
  export function createGatewayBrowserClientFixture(overrides?: {
    request?: (method: string, params?: unknown) => unknown;
  }): GatewayBrowserClient;
  export function createSessionContext(client: GatewayBrowserClient): ApplicationContext & {
    publishGatewaySnapshot(snapshot: ApplicationContext["gateway"]["snapshot"]): void;
  };
}

declare module "@ui/pages/new-session/draft-place-state.test-support.ts" {
  import type { Mock } from "vitest";
  import type { ModelCatalogEntry } from "@ui/api/types.ts";
  import type { ApplicationContext } from "@ui/app/context.ts";
  import type { DraftGatewayState } from "@ui/pages/new-session/draft-gateway-state.ts";
  import type { DraftPlaceBrowser } from "@ui/pages/new-session/draft-place-browser.ts";
  import type { DraftPlaceState } from "@ui/pages/new-session/draft-place-state.ts";
  import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
  import type { NewSessionPreference } from "@ui/pages/new-session/preferences.ts";
  export function createRepositoryFixture(options?: {
    workspaceGit?: boolean;
    unavailable?: boolean;
    data?: NewSessionRouteData;
    models?: ModelCatalogEntry[];
    cloudProfiles?: DraftGatewayState["cloudProfiles"];
  }): {
    state: DraftPlaceState;
    browser: DraftPlaceBrowser;
    context: ApplicationContext;
    gateway: DraftGatewayState;
    persistPreference: Mock;
    persistModelPreference: Mock;
    readPreference: Mock<() => NewSessionPreference>;
    request: Mock<(method: string, params?: Record<string, unknown>) => Promise<unknown>>;
    changed: Mock;
  };
}

declare module "@ui/pages/new-session/draft-submission-flow.test-support.ts" {
  import type { Mock } from "vitest";
  import type { ApplicationContext } from "@ui/app/context.ts";
  import type { DraftGatewayState } from "@ui/pages/new-session/draft-gateway-state.ts";
  import type { DraftPlaceState } from "@ui/pages/new-session/draft-place-state.ts";
  import type { DraftSubmissionFlow } from "@ui/pages/new-session/draft-submission-flow.ts";
  import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
  export function resetSubmissionMocks(): void;
  export function createDraftFixture(options?: {
    onChange?: () => void;
    phase?: "connected" | "connecting";
    agents?: unknown[];
    methods?: string[];
    scopes?: string[];
    selfUser?: { id: string };
    data?: NewSessionRouteData;
    request?: (method: string, params?: unknown) => Promise<unknown>;
    modelCatalog?: (params?: unknown) => Promise<unknown>;
    placementPolicy?: () => Promise<unknown>;
  }): {
    capabilities: DraftSubmissionFlow["capabilities"];
    context: ApplicationContext;
    flow: DraftSubmissionFlow;
    gateway: DraftGatewayState;
    place: DraftPlaceState;
    request: Mock<(method: string, params?: unknown) => Promise<unknown>>;
    changed: Mock;
  };
}
