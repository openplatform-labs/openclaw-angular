import { createPanelViews } from "./panel-views";
import { mountFrame } from "./testing/frame-fixture";

it("hides the panels in the settings, and the desktop also on the Systems page", async () => {
  const { frame, fixture, context } = await mountFrame("/usage");
  const panels = createPanelViews(frame);
  const suppressed = () => [
    panels.terminal().suppressed,
    panels.browser().suppressed,
    panels.desktop().suppressed,
  ];
  expect(suppressed()).toEqual([false, false, false]);
  await context.navigateAndWait("systems");
  await fixture.whenStable();
  expect(suppressed()).toEqual([false, false, true]);
  await context.navigateAndWait("appearance");
  await fixture.whenStable();
  expect(suppressed()).toEqual([true, true, true]);
});

it("gives the browser the credentials of the gateway only with a connection", async () => {
  const { frame, connect, fixture, runtime } = await mountFrame("/usage", {
    handlers: { "browser.request": () => ({}) },
  });
  const panels = createPanelViews(frame);
  expect(panels.browser()).toMatchObject({ client: null, available: false });
  await connect();
  await fixture.whenStable();
  expect(panels.browser()).toMatchObject({
    client: runtime.gateway.snapshot.client,
    available: true,
    remoteAvailable: true,
  });
  expect(panels.terminal().available).toBe(false);
});
