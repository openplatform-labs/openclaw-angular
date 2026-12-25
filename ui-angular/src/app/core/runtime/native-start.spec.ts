import { ControlUiPluginRuntime } from "@ui/plugins/control-ui-runtime.ts";
import { startApp } from "../bootstrap/testing/startup-app";

const HEALTH = "__OPENCLAW_NATIVE_GATEWAY_HEALTH__";
const health = () => (Reflect.get(window, HEALTH) as { health: string } | undefined)?.health;

// The gateway of the test before reports its end after the hooks of that test.
beforeEach(() => void Reflect.deleteProperty(window, HEALTH));
afterEach(() => void vi.unstubAllGlobals());

it("reports the gateway to the app around the page from before the first connection", async () => {
  vi.stubGlobal("webkit", { messageHandlers: { openclawGateways: { postMessage: vi.fn() } } });
  const { owner, runtime, connect } = startApp("/cron");
  const started = owner.startNative();
  expect(owner.startNative()).toBe(started);
  await started;
  expect(runtime.gateway.snapshot.phase).toBe("stopped");
  expect(health()).toBe("unknown");
  await connect();
  expect(health()).toBe("ok");
});

it("needs no app, and starts the context once", async () => {
  const plugins = vi.spyOn(ControlUiPluginRuntime.prototype, "start");
  onTestFinished(() => plugins.mockRestore());
  const { owner } = startApp("/cron");
  await owner.startNative();
  expect(health()).toBeUndefined();
  expect(owner.start()).toBe(owner.start());
  await owner.start();
  expect(plugins).toHaveBeenCalledOnce();
});
