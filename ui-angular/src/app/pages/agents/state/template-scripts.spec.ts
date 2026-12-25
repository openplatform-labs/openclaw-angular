import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { createTemplateScripts } from "./template-scripts";
import { eventually } from "./testing/page-fixture";

const PATH = "scripts/setup.sh";

function mount(answers: Record<string, (params: unknown) => unknown> = {}, scopes?: string[]) {
  const calls: { method: string; params: unknown }[] = [];
  const handlers: typeof answers = {
    "templates.scripts.list": () => ({ paths: [PATH] }),
    "templates.scripts.review": () => ({ content: "echo hi", enabled: false, reviewToken: "t1" }),
    "templates.scripts.enable": () => ({ enabled: true }),
    ...answers,
  };
  const request: RequestHandler = async (method, params) => {
    calls.push({ method, params });
    return handlers[method]?.(params);
  };
  const fixture = createGatewayFixture({
    client: gatewayClient(request),
    phase: "connected",
    hello: gatewayHello([], scopes ?? ["operator.admin"]),
  });
  const agentId = signal<string | null>("main");
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  const scripts = runInInjectionContext(injector, () =>
    createTemplateScripts({ gateway: () => fixture.gateway, agentId }),
  );
  TestBed.tick();
  return {
    agentId,
    calls: (method: string) =>
      calls.filter((call) => call.method === method).map(({ params }) => params),
    fixture,
    handlers,
    replaceClient: () => {
      fixture.publish({ client: gatewayClient(request) });
      TestBed.tick();
    },
    scripts,
    ready: () => eventually(() => expect(scripts.rows()).toHaveLength(1)),
  };
}

describe("template scripts", () => {
  it("enables a script only with the token of its review", async () => {
    const page = mount();
    await page.ready();
    await page.scripts.enable(PATH);
    expect(page.calls("templates.scripts.enable")).toEqual([]);
    await page.scripts.review(PATH);
    expect(page.scripts.rows()[0]).toMatchObject({
      content: "echo hi",
      enabled: false,
      canEnable: true,
      canReview: false,
    });
    await page.scripts.enable(PATH);
    expect(page.calls("templates.scripts.enable")).toEqual([
      { agentId: "main", path: PATH, reviewToken: "t1" },
    ]);
    expect(page.scripts.rows()[0]).toMatchObject({
      content: "echo hi",
      enabled: true,
      canEnable: false,
    });
    await page.scripts.enable(PATH);
    expect(page.calls("templates.scripts.enable")).toHaveLength(1);
  });

  it("asks for a new review after a conflict or a failure", async () => {
    const page = mount({
      "templates.scripts.enable": () => ({ conflict: true, blockingPath: "scripts/old" }),
    });
    await page.ready();
    await page.scripts.review(PATH);
    await page.scripts.enable(PATH);
    expect(page.scripts.rows()[0]).toMatchObject({ canEnable: false, canReview: true });
    expect(page.scripts.rows()[0]?.problem).toContain("scripts/old");
    page.handlers["templates.scripts.review"] = () => {
      throw new Error("private detail");
    };
    await page.scripts.review(PATH);
    expect(page.scripts.rows()[0]?.problem).toBeTruthy();
    expect(page.scripts.rows()[0]?.problem).not.toContain("private detail");
    page.handlers["templates.scripts.review"] = () => ({ unavailable: true });
    await page.scripts.review(PATH);
    expect(page.scripts.rows()[0]?.canReview).toBe(false);
  });

  it.each(["agent", "connection"])("drops a review when the %s changes", async (change) => {
    const slow = Promise.withResolvers<unknown>();
    const page = mount();
    await page.ready();
    await page.scripts.review(PATH);
    page.handlers["templates.scripts.enable"] = () => slow.promise;
    const enabling = page.scripts.enable(PATH);
    void page.scripts.enable(PATH);
    page.scripts.cancel(PATH);
    expect(page.scripts.rows()[0]).toMatchObject({ busy: true, content: "echo hi" });
    if (change === "agent") {
      page.agentId.set("writer");
      TestBed.tick();
    } else {
      page.replaceClient();
    }
    slow.resolve({ enabled: true });
    await enabling;
    await page.ready();
    expect(page.scripts.rows()[0]).toMatchObject({
      busy: false,
      canReview: true,
      enabled: false,
    });
    expect(page.scripts.rows()[0]?.content).toBeUndefined();
    expect(page.calls("templates.scripts.enable")).toHaveLength(1);
  });

  it("reads nothing without admin access or an agent that can be written", async () => {
    const page = mount({}, ["operator.read"]);
    expect(page.calls("templates.scripts.list")).toEqual([]);
    const other = mount();
    other.agentId.set(null);
    TestBed.tick();
    expect(other.scripts.rows()).toEqual([]);
  });

  it("offers to read the list again after a failure", async () => {
    const page = mount({
      "templates.scripts.list": () => {
        throw new Error("down");
      },
    });
    await eventually(() => expect(page.scripts.listError()).toBeTruthy());
    page.handlers["templates.scripts.list"] = () => ({ paths: [PATH] });
    await page.scripts.retryList();
    expect(page.scripts.listError()).toBeNull();
    expect(page.scripts.rows()).toHaveLength(1);
  });
});
