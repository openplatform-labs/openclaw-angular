import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { APPLICATION_GATEWAY } from "../gateway/gateway.service";
import { GatewayAccessService } from "./gateway-access";
import { createGatewayFixture, gatewayHello } from "./testing/gateway-fixture";

function setup(hello = gatewayHello(["cron.list", "cron.add"], ["operator.read"])) {
  const source = createGatewayFixture({ hello });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: source.gateway }],
  });
  return { source, access: TestBed.inject(GatewayAccessService) };
}

it("combines connection, advertisement and scope, and names the reason", () => {
  const { source, access } = setup();
  const list = access.method("cron.list", "operator.read");
  expect(list()).toEqual({ allowed: true, presentable: true, cause: null });
  expect(access.check("cron.add", "operator.write").cause).toBe("missing-scope");
  expect(access.check("cron.gone", "operator.read").cause).toBe("method-unavailable");
  expect(access.canCall("cron.gone", "operator.read", { requireAdvertisement: false })).toBe(true);

  source.publish({ phase: "reconnecting" });
  expect(list()).toEqual({ allowed: false, presentable: true, cause: "disconnected" });
  source.publish({ phase: "connected", hello: gatewayHello(["cron.add"], ["operator.write"]) });
  expect(list().cause).toBe("method-unavailable");
  expect(access.canCall("cron.add", "operator.write")).toBe(true);
});

it("treats a missing auth object as the operator helpers do", () => {
  const { source, access } = setup();
  expect(access.operator()).toMatchObject({ canRead: true, canWrite: false, canAdmin: false });
  source.publish({ hello: null });
  expect(access.operator()).toEqual({
    canRead: true,
    canReadOwn: true,
    canWrite: true,
    canAdmin: true,
    canPair: false,
    canReviewApprovals: true,
    canGrantApprovals: false,
  });
  expect(access.canCall("cron.list", "operator.read", { requireAdvertisement: false })).toBe(false);
});
