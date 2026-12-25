/** Original tests and their support, which `prepare:ui` writes no types for. */
declare module "@ui/pages/model-setup/*.test.ts";

declare module "@ui/api/gateway-socket.test-support.ts" {
  type MockWebSocket = {
    readonly sent: string[];
    emitOpen(): void;
    emitConnectChallenge(payload: { nonce: string; ts: number }): void;
    emitMessage(message: unknown): void;
  };
  export const HealthRespondingWebSocket: new (url: string) => MockWebSocket;
  export const wsInstances: MockWebSocket[];
}

declare module "@ui/pages/model-setup/model-setup-first-run.test-support.ts" {
  type Detection = import("@ui/api/types.ts").SystemAgentSetupDetectResult;
  type Candidate = Detection["candidates"][number];
  type SignIn = NonNullable<Detection["authOptions"]>[number];
  type NextResult = import("@ui/api/types.ts").WizardNextResult;
  type Client = import("@ui/api/gateway.ts").GatewayBrowserClient;
  type Context = import("@ui/app/context.ts").ApplicationContext;
  type Snapshot = import("@ui/app/context.ts").ApplicationGateway["snapshot"];
  type Page = HTMLElement & {
    routeData?: { firstRun: boolean };
    discoveryOpen?: boolean;
    readonly updateComplete: Promise<boolean>;
  };
  type Request = import("vitest").Mock<Client["request"]>;

  export const detection: Detection;
  export const running: { readonly done: false; readonly status: "running" };
  export const pendingReceipt: () => string | null;
  export const missingWizardError: () => Error;
  export const configuredDetection: (configuredModel: string) => Detection;
  export const authButton: (page: ParentNode, id: string) => HTMLButtonElement | null;
  export const waitForElement: (page: ParentNode, selector: string) => Promise<void>;
  export const waitForText: (page: Node, text: string) => Promise<void>;
  export const runningStep: (step: NonNullable<NextResult["step"]>) => NextResult;
  export function authOption(
    id: string,
    label?: string,
    kind?: SignIn["kind"],
    featured?: boolean,
  ): SignIn;
  export function candidate(
    kind: Candidate["kind"],
    modelRef: string,
    credentials?: boolean,
  ): Candidate;
  export function useFirstRunFixtures(
    privateKey: string,
    restoreTimers?: boolean,
    session?: boolean,
  ): void;
  export function mockRequests(
    request: Request,
    handlers: Record<string, (params: unknown) => unknown>,
  ): void;
  export function createFirstRunContext(
    refreshError?: string,
    beforeRefresh?: () => Promise<void>,
  ): {
    client: Client;
    context: Context;
    request: Request;
    setupOptions: Request;
    snapshot: Snapshot & { hello: NonNullable<Snapshot["hello"]> };
    publishGatewaySnapshot(snapshot: Snapshot): void;
  };
  export function mountDetection(
    context: Context,
    client: Client,
    result?: Partial<Detection>,
    firstRun?: boolean,
  ): Promise<{ page: Page; provider: HTMLElement }>;
  export function modalButton(page: ParentNode, label: string): HTMLButtonElement | undefined;
  export function callsFor<T extends readonly unknown[]>(
    request: { mock: { calls: T[] } },
    method: string,
  ): T[];
  export function setInput(page: ParentNode, selector: string, value: string): void;
  export function answerWizard(page: Page, value: string, selector?: string): Promise<void>;
  export function enterManualKey(page: Page, provider: string, key: string): Promise<void>;
  export function clickCandidate(page: Page, kind: string): Promise<void>;
  export function selectManualProvider(page: Page, providerId: string): Promise<void>;
}
