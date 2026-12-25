import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  ControlUiSessionPullRequest,
  ControlUiSessionPullRequestCheckDetails,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { createDeliveryGateway } from "../testing/delivery-gateway";
import { check, checkDetails, pullRequest } from "../testing/pull-requests";
import { createChecksDisclosure } from "./checks-disclosure";
import { createCiDetails } from "./ci-details";

const HEAD = "a".repeat(40);

function mount(open = true) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-14T00:02:00Z"));
  onTestFinished(() => void vi.useRealTimers());
  const harness = createDeliveryGateway();
  harness.request.mockResolvedValue(checkDetails());
  const gateway = signal<ApplicationGateway | undefined>(harness.gateway);
  const request = signal<ControlUiSessionPullRequest | undefined>(pullRequest({ headSha: HEAD }));
  const sessionKey = signal("agent:main:main");
  const presented = signal(true);
  const page = createPageInjector();
  const { details, disclosure } = runInInjectionContext(page, () => {
    const menu = createChecksDisclosure({ presented });
    return {
      disclosure: menu,
      details: createCiDetails({
        gateway,
        pullRequest: request,
        sessionKey,
        visible: menu.shown,
        close: menu.close,
      }),
    };
  });
  const settle = async (milliseconds = 0) => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(milliseconds);
    TestBed.tick();
  };
  disclosure.toggle(open);
  return {
    harness,
    request: harness.request,
    gateway,
    pullRequest: request,
    sessionKey,
    presented,
    page,
    details,
    disclosure,
    settle,
    names: () => details.view().jobs.map((job) => job.name),
  };
}

/** Port of "CI job details" in chat-pull-requests.test.ts and of chat-ci-details.test.ts. */
describe("checks of a pull request", () => {
  it("shows failures first, their steps in order, and skipped jobs apart", async () => {
    const ci = mount();
    TestBed.tick();
    expect(ci.details.view()).toMatchObject({ loading: "Loading jobs and steps…", busy: true });
    await ci.settle();
    const view = ci.details.view();
    expect(view).toMatchObject({ loading: undefined, notice: undefined, busy: false });
    expect(ci.names()).toEqual(["Lint", "Tests", "Build"]);
    expect(view.skipped).toMatchObject({ label: "1 skipped", jobs: [{ name: "Deploy" }] });
    expect(view.jobs[0]).toMatchObject({
      open: true,
      status: { state: "failed", label: "Failed" },
      duration: "1m 12s",
      link: { label: "Open job on GitHub" },
      noSteps: undefined,
    });
    expect(view.jobs[0]?.steps.map((step) => [step.name, step.status.state])).toEqual([
      ["Set up job", "passed"],
      ["Install", "passed"],
      ["Lint sources", "failed"],
      ["Upload report", "skipped"],
    ]);
    expect(view.jobs[1]).toMatchObject({
      open: false,
      noSteps: "Step details are not available yet.",
    });
    ci.details.toggle(3, false);
    ci.details.toggle(2, true);
    expect(ci.details.view().jobs.map((job) => job.open)).toEqual([false, true, false]);
    // What the user chose stays through a refresh.
    await ci.settle(30_000);
    expect(ci.details.view().jobs.map((job) => job.open)).toEqual([false, true, false]);
  });

  it("reads completed checks again, so that a new run of the same commit shows", async () => {
    const ci = mount();
    const completed = checkDetails({ checks: [check(1, "Build", "passed")] });
    ci.request
      .mockResolvedValueOnce(completed)
      .mockResolvedValueOnce(completed)
      .mockResolvedValue(checkDetails({ checks: [check(5, "Build rerun", "running")] }));
    await ci.settle();
    expect(ci.request).toHaveBeenCalledTimes(1);
    ci.pullRequest.set(pullRequest({ headSha: HEAD, title: "Refreshed" }));
    await ci.settle();
    expect(ci.request).toHaveBeenCalledTimes(1);
    await ci.settle(30_000);
    expect(ci.request).toHaveBeenCalledTimes(2);
    await ci.settle(30_000);
    expect(ci.names()).toEqual(["Build rerun"]);
    ci.presented.set(false);
    await ci.settle(60_000);
    expect(ci.request).toHaveBeenCalledTimes(3);
    ci.presented.set(true);
    await ci.settle();
    expect(ci.request).toHaveBeenCalledTimes(4);
  });

  it.each(["closed", "session", "gateway", "head"] as const)(
    "drops a read when it is retired by: %s",
    async (change) => {
      const ci = mount();
      const next = createDeliveryGateway();
      const pending = Promise.withResolvers<ControlUiSessionPullRequestCheckDetails>();
      ci.request
        .mockReturnValueOnce(pending.promise)
        .mockResolvedValue(checkDetails({ checks: [] }));
      await ci.settle();
      const abort = ci.request.mock.calls[0]?.[2]?.signal;
      if (change === "closed") {
        ci.disclosure.toggle(false);
      } else if (change === "session") {
        ci.sessionKey.set("agent:other:main");
      } else if (change === "gateway") {
        next.request.mockResolvedValue(checkDetails({ checks: [] }));
        ci.gateway.set(next.gateway);
      } else {
        ci.pullRequest.set(pullRequest({ headSha: "b".repeat(40) }));
      }
      // The answer arrives before the view was updated.
      pending.resolve(checkDetails());
      await ci.settle();
      expect(abort?.aborted).toBe(true);
      expect(ci.names()).toEqual([]);
      expect(ci.disclosure.open()).toBe(change === "gateway" || change === "head");
      expect(ci.request).toHaveBeenCalledTimes(change === "head" ? 2 : 1);
      expect(next.request).toHaveBeenCalledTimes(change === "gateway" ? 1 : 0);
      expect(ci.details.view().notice).toBeUndefined();
    },
  );

  it("shows a failure without secrets, and reads again on request only", async () => {
    const ci = mount();
    await ci.settle();
    ci.request.mockRejectedValue(new Error("GitHub request failed: token=synthetic-secret"));
    await ci.settle(30_000);
    expect(ci.names()).toEqual([]);
    expect(ci.details.view().notice).toMatchObject({
      state: "unavailable",
      text: "GitHub request failed: token=[redacted]",
      retry: { disabled: false },
    });
    await ci.settle(60_000);
    expect(ci.request).toHaveBeenCalledTimes(2);
    ci.request.mockResolvedValue(checkDetails());
    ci.details.retry();
    expect(ci.details.view()).toMatchObject({ notice: undefined, busy: true });
    await ci.settle();
    expect(ci.details.view().notice).toBeUndefined();
    expect(ci.names()).toHaveLength(3);
  });

  it("clears the jobs without a connection, and reads them after a reconnect", async () => {
    const ci = mount();
    await ci.settle();
    ci.harness.publish({ phase: "offline" });
    await ci.settle();
    expect(ci.names()).toEqual([]);
    expect(ci.details.view().notice?.text).toContain("Couldn’t load all CI details");
    ci.harness.publish({ phase: "connected" });
    await ci.settle();
    expect(ci.details.view().notice).toBeUndefined();
    expect(ci.names()).toHaveLength(3);
  });

  it("waits as long as the server asks", async () => {
    const ci = mount();
    ci.request.mockResolvedValueOnce(
      checkDetails({ checks: [], status: "unavailable", rateLimited: true, retryAfterMs: 30_000 }),
    );
    await ci.settle();
    expect(ci.details.view().notice).toMatchObject({
      state: "rate-limited",
      text: "GitHub is limiting requests for CI details. Any CI details shown may be out of date.",
      retryAfter: "Try again in 30s.",
      retry: { disabled: true },
    });
    ci.details.retry();
    await ci.settle(29_999);
    expect(ci.request).toHaveBeenCalledTimes(1);
    await ci.settle(1);
    expect(ci.request).toHaveBeenCalledTimes(1);
    expect(ci.details.view().notice).toMatchObject({
      retryAfter: undefined,
      retry: { disabled: false },
    });
    ci.details.retry();
    await ci.settle();
    expect(ci.request).toHaveBeenCalledTimes(2);
    expect(ci.names()).toHaveLength(3);
  });

  it("has no steps for other checks, and no link that is not safe", async () => {
    const ci = mount();
    const reply = (detailsUrl: string) =>
      checkDetails({ checks: [check(5, "Audit", "passed", { source: "check", detailsUrl })] });
    ci.request.mockResolvedValue(reply("javascript:alert(1)"));
    await ci.settle();
    expect(ci.details.view().jobs[0]).toMatchObject({
      noSteps: "This check does not provide GitHub Actions steps.",
      steps: [],
      link: undefined,
    });
    ci.request.mockResolvedValue(reply("https://ci.example.test/build/5"));
    await ci.settle(30_000);
    expect(ci.details.view().jobs[0]?.link).toEqual({
      href: "https://ci.example.test/build/5",
      label: "Open check details",
    });
  });

  it("reads nothing while it is closed, and stops with its row", async () => {
    const ci = mount(false);
    await ci.settle(60_000);
    expect(ci.request).not.toHaveBeenCalled();
    expect(ci.disclosure.visited()).toBe(false);
    ci.disclosure.toggle(true);
    ci.request.mockResolvedValue(checkDetails({ checks: [] }));
    await ci.settle();
    expect(ci.details.view().empty).toBe("No check details are available for this commit.");
    ci.page.destroy();
    await ci.settle(60_000);
    expect(ci.request).toHaveBeenCalledOnce();
    expect(ci.harness.listeners.size).toBe(0);
  });
});

describe("CI menu of a row", () => {
  it("closes when its surface does, and keeps what it showed", () => {
    const presented = signal(true);
    const dismissed = signal(false);
    const menu = runInInjectionContext(createPageInjector(), () =>
      createChecksDisclosure({ presented, dismissed }),
    );
    menu.toggle(true);
    expect([menu.shown(), menu.visited()]).toEqual([true, true]);
    presented.set(false);
    expect([menu.open(), menu.shown(), menu.visited()]).toEqual([true, false, true]);
    presented.set(true);
    dismissed.set(true);
    TestBed.tick();
    expect(menu.open()).toBe(false);
    dismissed.set(false);
    TestBed.tick();
    expect([menu.shown(), menu.visited()]).toEqual([false, true]);
  });
});
