import { signal } from "@angular/core";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { templateCreatorFlow } from "@ui/pages/templates/creator-flow.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createTemplateCreatorSidebarReview, templateReviewTarget } from "./creator-placement";
import {
  createTemplateCreatorReview,
  templatePublishStatus,
  type TemplateCreatorReview,
} from "./creator-review";
import {
  createCreatorFixture,
  mountInlineReview,
  openCreatorReview,
  pendingPublication,
  reviewed,
  target,
} from "./testing/creator-fixture";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function publishAction(review: TemplateCreatorReview) {
  const action = review.card()?.action;
  if (action?.kind !== "publish") {
    throw new Error(`No publication is offered: ${action?.kind}`);
  }
  return action;
}

async function readyReview(options: Parameters<typeof createCreatorFixture>[0] = {}) {
  const fixture = createCreatorFixture(options);
  const opened = openCreatorReview(fixture);
  await waitForSettled(() => expect(opened.review.card()?.status).toBe("unpublished"));
  return { ...fixture, ...opened };
}

describe("ClawHub sign-in", () => {
  it.each(["copied", "denied", "blocked"])(
    "hands the code to ClawHub (%s), then resumes the same draft",
    async (outcome) => {
      const verificationUrl = "https://clawhub.example/cli/device";
      const userCode = "ZYXW-2345";
      const { agentId, draftId, sessionKey: sourceSessionKey } = target;
      const started = createDeferredCore();
      let approved = false;
      const fixture = createCreatorFixture({
        signIn: true,
        answer: async (method, params) => {
          if (method === "templates.drafts.signIn") {
            expect(params).toMatchObject({ agentId, draftId, sourceSessionKey });
            switch (params["action"]) {
              case "status":
                return { status: "required" };
              case "start":
                await started.promise;
                return {
                  status: "pending",
                  requestId: "one",
                  verificationUrl,
                  userCode,
                  pollAfterMs: 20,
                  expiresAt: Date.now() + 60_000,
                };
              default:
                expect(params["requestId"]).toBe("one");
                approved = true;
                return { status: "connected" };
            }
          }
          if (method === "templates.drafts.read") {
            return {
              revision: approved ? "ready" : "drafting",
              content: JSON.stringify({ scope: approved ? reviewed.scope : {} }),
            };
          }
          return undefined;
        },
      });
      const { placement } = mountInlineReview(fixture);
      const flow = templateCreatorFlow(fixture.context, target);
      const review = createRoot(() => createTemplateCreatorReview(() => flow));
      const write = createDeferredCore();
      const writeText = vi.fn(() => write.promise);
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      const replace = vi.fn();
      const close = vi.fn();
      // SAFETY: only these members of the reserved window are used.
      const tab = { location: { replace }, close } as unknown as Window;
      const open = vi.spyOn(window, "open").mockReturnValue(outcome === "blocked" ? null : tab);
      flush();
      await vi.advanceTimersByTimeAsync(1);
      expect(placement()).toMatchObject({ status: "ready", flow });
      const signIn = review.signIn()!;
      expect(review.card()).toBeNull();
      expect(signIn.status()).toBe("Sign in to ClawHub");
      expect(signIn.buttonLabel()).toBe("Sign in");

      void signIn.activate();
      void signIn.activate();
      await vi.advanceTimersByTimeAsync(1);
      expect(signIn.starting()).toBe(true);
      started.resolve();
      await vi.advanceTimersByTimeAsync(1);
      const starts = fixture
        .calls("templates.drafts.signIn")
        .filter((params) => params["action"] === "start");
      expect(starts).toHaveLength(1);
      expect(signIn.status()).toBe(userCode);
      expect(signIn.showsCode()).toBe(true);
      expect(signIn.buttonLabel()).toBe("Copy & open ClawHub");
      expect(signIn.manual()).toBeNull();
      expect(open).not.toHaveBeenCalled();
      expect(writeText).not.toHaveBeenCalled();

      void signIn.activate();
      expect(writeText).toHaveBeenCalledWith(userCode);
      expect(writeText).toHaveBeenCalledBefore(open);
      expect(open).toHaveBeenCalledTimes(1);
      expect(replace).not.toHaveBeenCalled();
      if (outcome === "denied") {
        write.reject(new Error("Permission denied"));
      } else {
        write.resolve();
      }
      await vi.advanceTimersByTimeAsync(0);
      if (outcome === "copied") {
        expect(replace).toHaveBeenCalledWith(verificationUrl);
        expect(signIn.manual()).toBeNull();
      } else {
        expect(replace).not.toHaveBeenCalled();
        expect(signIn.manual()).toEqual({
          message:
            outcome === "denied"
              ? "Copy the code manually, then open ClawHub."
              : "Code copied. Open ClawHub to continue.",
          verificationUrl,
        });
        expect(close).toHaveBeenCalledTimes(outcome === "denied" ? 1 : 0);
      }
      await vi.advanceTimersByTimeAsync(30);
      expect(review.signIn()).toBeNull();
      expect(review.card()?.statusLabel).toBe("Unpublished");
      publishAction(review).openPreview();
      expect(review.preview()?.review.displayName).toBe(reviewed.displayName);
      review.preview()!.close();
      expect(review.preview()).toBeNull();
      expect(fixture.calls("templates.drafts.review")).toEqual([{ agentId, draftId }]);
      expect(fixture.calls("chat.send")).toHaveLength(0);
      expect(fixture.calls("templates.drafts.publish")).toHaveLength(0);
    },
  );

  it("cancels the shown request and explains the result", async () => {
    const fixture = createCreatorFixture({
      signIn: true,
      answer: (method, params) =>
        method !== "templates.drafts.signIn"
          ? undefined
          : params["action"] === "status"
            ? { status: "required" }
            : params["action"] === "start"
              ? {
                  status: "pending",
                  requestId: "one",
                  verificationUrl: "https://clawhub.example/cli/device",
                  userCode: "ZYXW-2345",
                  pollAfterMs: 60_000,
                  expiresAt: Date.now() + 60_000,
                }
              : { status: "cancelled" },
    });
    mountInlineReview(fixture);
    const flow = templateCreatorFlow(fixture.context, target);
    const review = createRoot(() => createTemplateCreatorReview(() => flow));
    flush();
    await vi.advanceTimersByTimeAsync(1);
    const signIn = review.signIn()!;
    void signIn.activate();
    await vi.advanceTimersByTimeAsync(1);
    signIn.cancel();
    await vi.advanceTimersByTimeAsync(1);
    expect(signIn.status()).toBe("Sign-in cancelled. Your private draft is saved.");
    expect(signIn.showsCode()).toBe(false);
    expect(fixture.calls("templates.drafts.signIn").at(-1)).toMatchObject({
      action: "cancel",
      requestId: "one",
    });
  });

  it("refuses an approval address that is not a web address", async () => {
    const fixture = createCreatorFixture({
      signIn: true,
      answer: (method, params) =>
        method !== "templates.drafts.signIn"
          ? undefined
          : params["action"] === "status"
            ? { status: "required" }
            : {
                status: "pending",
                requestId: "one",
                verificationUrl: "javascript:alert(1)",
                userCode: "ZYXW-2345",
                pollAfterMs: 60_000,
                expiresAt: Date.now() + 60_000,
              },
    });
    mountInlineReview(fixture);
    const flow = templateCreatorFlow(fixture.context, target);
    const review = createRoot(() => createTemplateCreatorReview(() => flow));
    flush();
    await vi.advanceTimersByTimeAsync(1);
    void review.signIn()!.activate();
    await vi.advanceTimersByTimeAsync(1);
    expect(review.signIn()!.status()).toBe(
      "Couldn’t confirm sign-in. Your private draft is saved.",
    );
    expect(review.signIn()!.manual()).toBeNull();
  });
});

describe("Publication", () => {
  it("offers a retry without a card when the first review fails", async () => {
    let failed = false;
    const retry = createDeferredCore<unknown>();
    const fixture = createCreatorFixture({
      answer: (method) => {
        if (method !== "templates.drafts.review") {
          return undefined;
        }
        if (!failed) {
          failed = true;
          throw new Error("Draft review failed");
        }
        return retry.promise;
      },
    });
    const { review } = openCreatorReview(fixture);
    await waitForSettled(() =>
      expect(review.failure()).toMatchObject({
        title: "Draft unavailable",
        message: "Draft review failed",
        retryLabel: "Try again",
      }),
    );
    expect(review.card()).toBeNull();
    review.failure()!.retry();
    expect(review.failure()).toBeNull();
    expect(review.card()).toBeNull();
    retry.resolve(reviewed);
    await waitForSettled(() => expect(review.card()?.action?.kind).toBe("publish"));
  });

  it("keeps one card through a single publication and its pending receipt", async () => {
    const pending = createDeferredCore<unknown>();
    const { review, flow, calls, setAnswer } = await readyReview({
      review: { ...reviewed, skippedBinaryFiles: 2 },
      answer: (method) => (method === "templates.drafts.publish" ? pending.promise : undefined),
    });
    expect(review.card()).toMatchObject({
      statusLabel: "Unpublished",
      name: "Research Brief",
      byline: "by @maker",
      description: reviewed.description,
      hint: null,
      error: null,
    });
    expect(review.card()!.skippedFiles).toContain("skips non-text files");
    const { publish } = publishAction(review);
    publish();
    publish();
    expect(review.card()).toMatchObject({
      status: "publishing",
      action: { kind: "busy", label: "Publishing" },
    });
    expect(calls("templates.drafts.publish")).toHaveLength(1);
    pending.resolve(pendingPublication);
    await waitForSettled(() => expect(review.card()?.statusLabel).toBe("Pending"));
    expect(review.card()).toMatchObject({
      hint: null,
      action: { kind: "submission", href: `${pendingPublication.url}?view=submission` },
    });
    setAnswer(() => {
      throw new Error("offline");
    });
    await flow.checkPublication();
    expect(review.card()).toMatchObject({
      status: "pending",
      hint: "OpenClaw couldn’t check your submission’s status. It’ll check again while this review is open.",
      error: null,
      action: { kind: "submission" },
    });
  });

  it.each(["none", "unconfirmed", "transport"])(
    "keeps a failure (%s) honest and never sends the draft again by itself",
    async (effect) => {
      const { review, calls, setAnswer } = await readyReview();
      setAnswer((method) => {
        if (method === "templates.drafts.publish") {
          throw effect === "transport"
            ? new Error("offline")
            : new GatewayRequestError({
                code: "UNAVAILABLE",
                message: "Not accepted",
                details: { templatePublication: { effect } },
              });
        }
        return undefined;
      });
      publishAction(review).publish();
      await waitForSettled(() =>
        expect(review.card()?.statusLabel).toBe(
          effect === "none" ? "Not published" : "Unconfirmed",
        ),
      );
      expect(review.card()?.error).toBe(effect === "transport" ? "offline" : "Not accepted");
      const action = review.card()!.action!;
      if (effect === "none") {
        expect(action).toMatchObject({ kind: "retry", label: "Retry" });
        if (action.kind === "retry") {
          action.run();
        }
        await waitForSettled(() => expect(review.card()?.action?.kind).toBe("publish"));
      } else {
        const lookup = createDeferredCore<unknown>();
        setAnswer((method) => (method === "templates.drafts.review" ? lookup.promise : undefined));
        expect(action.kind).toBe("check");
        if (action.kind === "check") {
          action.run();
        }
        expect(review.card()).toMatchObject({
          status: "checkingStatus",
          error: null,
          action: { kind: "busy", label: "Checking…" },
        });
        expect(calls("templates.drafts.review").at(-1)).toMatchObject({ checkPublication: true });
        lookup.resolve({ ...reviewed, publicationState: { status: "unconfirmed" } });
        await waitForSettled(() => expect(review.card()?.status).toBe("unconfirmed"));
      }
      expect(calls("templates.drafts.publish")).toHaveLength(1);
    },
  );

  it("keeps the receipt for a later review and shows the confirmed publication", async () => {
    const fixture = await readyReview();
    const publication = { ...pendingPublication, attemptId: "attempt-1" };
    fixture.setAnswer((method) =>
      method === "templates.drafts.publish"
        ? publication
        : method === "templates.drafts.review"
          ? {
              ...reviewed,
              publicationState: {
                status: "published",
                publication: { ...publication, publicationStatus: "published" },
              },
            }
          : undefined,
    );
    await fixture.flow.publish();
    fixture.flow.retirePresentation();
    const inline = mountInlineReview(fixture);
    await waitForSettled(() => expect(inline.placement().status).toBe("ready"));
    await waitForSettled(() =>
      expect(fixture.review.card()).toMatchObject({
        statusLabel: "Published",
        action: { kind: "copy-link", url: pendingPublication.url },
      }),
    );
    expect(fixture.calls("templates.drafts.review").at(-1)).toMatchObject({
      checkPublication: true,
      attemptId: "attempt-1",
      reviewToken: reviewed.reviewToken,
    });
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(1);
  });

  it("closes the preview when the draft changes and publishes only what was shown", async () => {
    const fixture = await readyReview();
    const { review, flow } = fixture;
    publishAction(review).openPreview();
    const shown = review.preview()!;
    const updated = { ...reviewed, revision: "c".repeat(64), reviewToken: "d".repeat(64) };
    fixture.setAnswer((method) =>
      method === "templates.drafts.read"
        ? { revision: updated.revision, content: JSON.stringify({ scope: {} }) }
        : undefined,
    );
    await vi.advanceTimersByTimeAsync(2_500);
    expect(review.preview()).toBeNull();
    expect(review.card()).toMatchObject({
      status: "updating",
      action: { kind: "busy", label: "Preparing…" },
    });
    await flow.publish();

    let refused = false;
    fixture.setAnswer((method) => {
      if (method === "templates.drafts.read") {
        return { revision: "e".repeat(64), content: JSON.stringify({ scope: reviewed.scope }) };
      }
      if (method === "templates.drafts.review" && !refused) {
        refused = true;
        throw new Error("Draft read failed");
      }
      return method === "templates.drafts.review" ? updated : undefined;
    });
    await vi.advanceTimersByTimeAsync(2_500);
    expect(review.card()).toMatchObject({
      statusLabel: "Draft unavailable",
      error: "Draft read failed",
      action: { kind: "retry", label: "Try again" },
    });
    const { action } = review.card()!;
    if (action?.kind === "retry") {
      action.run();
    }
    await waitForSettled(() => expect(review.card()?.action?.kind).toBe("publish"));
    shown.publish();
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(0);
  });

  it("records the result of a publication after its card was removed", async () => {
    const fixture = createCreatorFixture();
    const flow = templateCreatorFlow(fixture.context);
    flow.open(target.agentId, target.draftId, target.sessionKey);
    let unmount = () => {};
    const review = createRoot((dispose) => {
      unmount = dispose;
      return createTemplateCreatorReview(() => flow);
    });
    await waitForSettled(() => expect(review.card()?.action?.kind).toBe("publish"));
    const pending = createDeferredCore<unknown>();
    fixture.setAnswer((method) =>
      method === "templates.drafts.publish" ? pending.promise : undefined,
    );
    publishAction(review).publish();
    unmount();
    expect(flow.busy).toBe("publishing");
    pending.resolve(pendingPublication);
    await vi.advanceTimersByTimeAsync(0);
    expect(flow.publication?.publicationStatus).toBe("pending");
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(1);
  });
});

it.each([
  [{ busy: "publishing", publicationIssue: "failed" }, "publishing"],
  [{ busy: "reviewing", publicationIssue: "failed" }, "checkingStatus"],
  [{ publicationIssue: "failed" }, "notPublished"],
  [{ publication: { ...pendingPublication, publicationStatus: "published" } }, "published"],
  [{ busy: "reviewing", error: "old" }, "updating"],
  [{ reviewCurrent: false, error: "offline" }, "draftUnavailable"],
  [{ reviewCurrent: false }, "updating"],
  [{}, "unpublished"],
] as const)("maps %j to %s", (patch, status) => {
  expect(
    templatePublishStatus({
      busy: null,
      error: null,
      publication: null,
      publicationIssue: null,
      reviewCurrent: true,
      ...patch,
    }),
  ).toBe(status);
});

describe("Placement", () => {
  it("moves the draft from the side of the chat into the transcript", async () => {
    const fixture = createCreatorFixture();
    const sidebar = createRoot(() =>
      createTemplateCreatorSidebarReview({ context: fixture.context, sessionKey: () => undefined }),
    );
    const { flow } = openCreatorReview(fixture);
    expect(sidebar()).toBeNull();
    await waitForSettled(() => expect(sidebar()).toBe(flow));
    expect(templateCreatorFlow(fixture.context, target)).toBe(flow);
    const inline = mountInlineReview(fixture);
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(inline.placement()).toEqual({ status: "ready", flow });
    expect(sidebar()).toBeNull();
    expect(templateCreatorFlow(fixture.context)).not.toBe(flow);
    expect(templateCreatorFlow(fixture.context, target)).toBe(flow);
    expect(fixture.calls("chat.send")).toHaveLength(0);

    inline.unmount();
    const reads = fixture.calls("templates.drafts.read").length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fixture.calls("templates.drafts.read")).toHaveLength(reads);
    mountInlineReview(fixture);
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.calls("templates.drafts.read")).toHaveLength(reads + 1);
  });

  it("follows the session of the draft", async () => {
    const fixture = createCreatorFixture();
    const sessionKey = signal<string | undefined>("agent:research:dashboard:destination");
    const sidebar = createRoot(() =>
      createTemplateCreatorSidebarReview({ context: fixture.context, sessionKey }),
    );
    const { flow, review } = openCreatorReview(fixture);
    await waitForSettled(() => expect(review.card()?.status).toBe("unpublished"));
    expect(sidebar()).toBeNull();
    flow.open("research", "next-draft", sessionKey());
    await waitForSettled(() => expect(sidebar()).toBe(flow));
    flow.open("research", "other-draft", target.sessionKey);
    await waitForSettled(() => expect(review.card()?.status).toBe("unpublished"));
    expect(sidebar()).toBeNull();
    sessionKey.set(target.sessionKey);
    expect(sidebar()).toBe(flow);
  });

  it("reads the draft again on a new connection", async () => {
    const fixture = createCreatorFixture();
    const inline = mountInlineReview(fixture);
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.calls("templates.drafts.review")).toHaveLength(1);
    const { client } = fixture.context.gateway.snapshot;
    fixture.publish({ client: null, phase: "reconnecting" });
    flush();
    expect(inline.placement().status).toBe("unavailable");
    fixture.publish({ client, phase: "connected" });
    flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(inline.placement().status).toBe("ready");
    expect(fixture.calls("templates.drafts.review")).toHaveLength(2);
  });

  it("says why a review is not available", () => {
    const fixture = createCreatorFixture();
    const inline = mountInlineReview(fixture);
    fixture.setTemplatesEnabled(false);
    expect(inline.placement()).toEqual({
      status: "unavailable",
      message: expect.stringMatching(/\S/u),
    });
    expect(
      mountInlineReview(fixture, { ...target, sessionKey: "agent:other:main" }).placement(),
    ).toEqual({
      status: "invalid",
      message: "OpenClaw can’t open this Template review in this session.",
    });
  });

  it.each([
    ["no payload", undefined],
    ["another session", { ...target, sessionKey: "agent:research:other" }],
    ["another agent", { ...target, agentId: "main" }],
    ["an invalid draft", { ...target, draftId: "../../etc" }],
    ["a missing draft", { agentId: target.agentId, sessionKey: target.sessionKey }],
  ])("refuses a tool call with %s", (_reason, payload) => {
    expect(templateReviewTarget(payload, target.sessionKey, target.agentId)).toBeNull();
    expect(templateReviewTarget(target, target.sessionKey, undefined)).toEqual(target);
  });
});
