import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { i18n } from "@ui/i18n/index.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { beforeEach, describe, expect, it } from "vitest";
import { mount } from "../../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { eventually, settle } from "../state/testing/page-fixture";
import { AgentPanelFailure, AgentReadNotice, type AgentRead } from "./read-notice";

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));

describe("a read of an owner", () => {
  it("says why the newest one failed, and nothing while it runs", async () => {
    const first = Promise.withResolvers<Awaited<AgentRead>>();
    const view = mount(AgentReadNotice, { read: null });
    const alerts = () => view.texts("[role='alert']");
    expect(view.element.hidden).toBe(true);
    view.set("read", first.promise);
    expect(alerts()).toEqual([]);
    first.resolve({ error: "Inventory unavailable" });
    await eventually(() => expect(alerts()).toEqual(["Inventory unavailable"]));
    expect(view.element.hidden).toBe(false);
    const retry = Promise.withResolvers<Awaited<AgentRead>>();
    view.set("read", retry.promise);
    expect(alerts()).toEqual([]);
    retry.resolve({ result: null });
    await settle();
    expect(alerts()).toEqual([]);
    view.set("read", Promise.reject(new Error("Connection lost")));
    await eventually(() => expect(alerts()).toEqual(["Connection lost"]));
  });
});

describe("a panel that could not be read", () => {
  it("names a missing right without a retry", () => {
    const view = mount(AgentPanelFailure, {
      error: gatewayRequestError("FORBIDDEN", "missing scope: operator.read"),
    });
    expect(view.query("[role='alert']")).toBeNull();
    expect(view.texts("[role='status']")).toEqual([
      "You do not have access to this agent setting. Ask a Gateway operator for access.",
    ]);
    expect(view.findButton("Retry")).toBeNull();
  });

  it("offers a retry only where it can help", () => {
    let retries = 0;
    const retryable = gatewayRequestError("UNAVAILABLE", "Gateway is starting", {
      retryable: true,
    });
    expect(retryable).toBeInstanceOf(GatewayProtocolRequestError);
    const view = mount(AgentPanelFailure, { error: retryable });
    view.fixture.componentInstance.retry.subscribe(() => (retries += 1));
    expect(view.text(view.get("[role='alert']"))).toContain("Gateway is starting");
    view.button("Retry").click();
    expect(retries).toBe(1);
    view.set("error", new Error("Broken answer"));
    expect(view.text(view.get("[role='alert']"))).toContain("Broken answer");
    expect(view.findButton("Retry")).toBeNull();
  });
});
