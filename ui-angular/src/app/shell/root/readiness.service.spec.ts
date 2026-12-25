import { DestroyRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ControlUiReadinessOutlet } from "@ui/app/control-ui-readiness.ts";
import { createPageInjector, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { ReadinessService, type ReadinessElements } from "./readiness.service";
import { ShellRegistration } from "./shell-registration.service";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

afterEach(() => document.body.replaceChildren());

function setup(options: RootFixtureOptions = {}, elements?: ReadinessElements) {
  const fixture = setupRoot(options);
  const component = createPageInjector();
  const host = document.body.appendChild(document.createElement("div"));
  const readiness = TestBed.inject(ReadinessService);
  readiness.connect(host, elements, component.get(DestroyRef));
  return {
    ...fixture,
    component,
    host,
    readiness,
    async hook() {
      expect(window.openclawControlUi).toBeUndefined();
      return vi.waitFor(() => {
        const hook = window.openclawControlUi;
        if (!hook) {
          throw new Error("It is still loading.");
        }
        return hook;
      });
    },
  };
}

const connected = { phase: "connected", hello: gatewayHello() } as const;

function mountShell(component: ReturnType<typeof createPageInjector>) {
  const element = document.body.appendChild(document.createElement("section"));
  const settled = signal(false);
  const settlePresentation = vi.fn(async () => settled());
  // SAFETY: readiness calls settlePresentation() only.
  const routeOutlet = Object.assign(document.createElement("div"), {
    settlePresentation,
  }) as unknown as ControlUiReadinessOutlet;
  const navigationRendered = vi.fn(async () => true);
  TestBed.inject(ShellRegistration).mount(
    {
      element,
      routeOutlet,
      readiness: {
        activeSessionKey: "agent:main:main",
        navigationVisible: true,
        navigationRendered,
        terminalActivationReady: true,
        get pageSettled() {
          return settled();
        },
      },
    },
    component.get(DestroyRef),
  );
  return { settled, navigationRendered };
}

describe("window.openclawControlUi", () => {
  it("loads on the first read and tells when the page is final", async () => {
    const { hook: read, component, host } = setup({ snapshot: connected });
    const { settled, navigationRendered } = mountShell(component);
    const hook = await read();
    TestBed.tick();
    await vi.waitFor(() => expect(navigationRendered).toHaveBeenCalled());
    expect(hook.snapshot()).toMatchObject({ gatewayPhase: "connected", routeReady: false });
    settled.set(true);
    TestBed.tick();
    await vi.waitFor(() =>
      expect(hook.snapshot()).toMatchObject({
        booted: true,
        routeReady: true,
        sessionKey: "agent:main:main",
        terminalActivationReady: true,
      }),
    );
    expect(window.openclawControlUi).toBe(hook);
    settled.set(false);
    TestBed.tick();
    expect(hook.snapshot().routeReady).toBe(false);
    expect(host.isConnected).toBe(true);
  });

  it("is ready on the login page", async () => {
    const login = document.body.appendChild(document.createElement("form"));
    const { hook: read, host } = setup(
      { snapshot: { phase: "offline", lastError: "Refused" } },
      { login: () => login },
    );
    const hook = await read();
    TestBed.tick();
    await vi.waitFor(() => expect(hook.snapshot()).toMatchObject({ booted: true, ready: true }));
    expect(host.hasAttribute("data-openclaw-ready")).toBe(true);
  });

  it("knows the terminal of its own window", async () => {
    const terminal = Object.assign(document.createElement("div"), { available: true });
    document.body.append(terminal);
    const { hook: read } = setup(
      {
        snapshot: connected,
        focusLocation: { status: "valid", basePath: "", target: { kind: "terminal" } },
      },
      { terminal: () => terminal },
    );
    const hook = await read();
    TestBed.tick();
    await vi.waitFor(() =>
      expect(hook.snapshot()).toMatchObject({ ready: true, terminalActivationReady: true }),
    );
  });

  it("goes away with the root component, also while it loads", async () => {
    const first = setup();
    await first.hook();
    first.component.destroy();
    expect(Object.getOwnPropertyDescriptor(window, "openclawControlUi")).toBeUndefined();
    TestBed.resetTestingModule();
    const second = setup();
    expect(window.openclawControlUi).toBeUndefined();
    second.component.destroy();
    await vi.dynamicImportSettled();
    expect(Object.getOwnPropertyDescriptor(window, "openclawControlUi")).toBeUndefined();
  });
});
