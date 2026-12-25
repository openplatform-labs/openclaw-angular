import vm from 'node:vm';

export type RealmSocket = {
  onclose: ((event: CloseEvent) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  send(frame: string): void;
  close(code?: number, reason?: string): void;
};
type RequestHandler = (request: {
  params: unknown;
  respond(answer: unknown): void;
  emit(event: string, payload: unknown): void;
}) => void;
/** The parts of the test control of the in-page mock that this server uses. */
export type MockGateway = {
  setRequestHandler(method: string, handler: RequestHandler): void;
  setMethodResponse(method: string, answer: unknown): void;
};
export type GatewayRealm = { connect(url: string): RealmSocket; gateway: MockGateway };

const gatewayScript = /<script data-openclaw-control-ui-mock-gateway>([\s\S]*?)<\/script>/;

function createSessionStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, String(value)),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
  };
}

// Runs the in-page mock gateway in a minimal window. All sockets share it, so
// the fixture state lives until the server stops.
export function createGatewayRealm(html: string, origin: string): GatewayRealm {
  const script = gatewayScript.exec(html)?.[1];
  if (!script) {
    throw new Error('The Control UI mock did not produce its gateway script.');
  }
  const events = new EventTarget();
  const scope: Record<string, unknown> = {
    AbortController,
    AbortSignal,
    Blob,
    CloseEvent,
    DOMException,
    Event,
    EventTarget,
    Headers,
    MessageEvent,
    Request,
    Response,
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    WebSocket,
    addEventListener: events.addEventListener.bind(events),
    atob,
    btoa,
    clearInterval,
    clearTimeout,
    console,
    crypto,
    location: new URL('/', origin),
    performance,
    queueMicrotask,
    sessionStorage: createSessionStorage(),
    setInterval,
    setTimeout,
    structuredClone,
  };
  scope.window = scope;
  const context = vm.createContext(scope);
  vm.runInContext(script, context, { filename: 'control-ui-mock-gateway.js' });
  const connect: GatewayRealm['connect'] = vm.runInContext(
    '(url) => new window.WebSocket(url)',
    context,
  );
  const gateway: MockGateway = vm.runInContext('window.openclawControlUiE2eGateway', context);
  return { connect, gateway };
}
