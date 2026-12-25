import { TestBed } from "@angular/core/testing";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { describe, expect, it, vi } from "vitest";
import type { ConfirmDialogOptions } from "../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import {
  createRoot,
  flush,
  installDialogs,
  waitForSettled,
} from "../../agents/state/testing/page-root";
import {
  createTemplatesFixture,
  nextTurn,
  requestsOf,
  type TemplatesFixture,
} from "../catalog/testing/templates-fixture";
import { createTemplateUpload, type TemplateUpload } from "./template-upload";
import { reviewPlan, weatherSkillReview } from "./testing/plans";

const archive = (name = "example.tgz", content = "a") => new File([content], name);
const warned = () =>
  reviewPlan({ riskAcknowledgementRequired: true, trustWarning: "Package warning" });

function mountUpload(
  options: {
    plan?: () => unknown;
    apply?: () => unknown;
    confirm?: (options: ConfirmDialogOptions) => Promise<boolean>;
  } = {},
) {
  const confirm = vi.fn(options.confirm ?? (() => Promise.resolve(true)));
  const fixture = createTemplatesFixture();
  TestBed.overrideProvider(APPLICATION_CONTEXT, { useValue: fixture.context });
  installDialogs({ confirm });
  const original = fixture.request.getMockImplementation()!;
  const roster = vi.fn((): unknown => undefined);
  fixture.request.mockImplementation((method, params, requestOptions) => {
    switch (method) {
      case "templates.add.plan":
        return Promise.resolve().then(options.plan ?? (() => reviewPlan()));
      case "templates.add.apply":
        return Promise.resolve().then(
          options.apply ??
            (() => ({ status: "complete", agentId: "example", sessionKey: "agent:example:main" })),
        );
      case "agents.list":
        return roster() ?? original(method, params, requestOptions);
      default:
        return original(method, params, requestOptions);
    }
  });
  const addAgent = (id: string) =>
    roster.mockReturnValue({
      defaultId: "harbor",
      mainKey: "main",
      scope: "per-sender",
      agents: [
        { id: "harbor", name: "Harbor" },
        { id, name: "Example briefing" },
      ],
    });
  let unmount = () => {};
  const upload = createRoot((dispose) => {
    unmount = dispose;
    return createTemplateUpload();
  });
  flush();
  return { ...fixture, upload, confirm, roster, addAgent, unmount };
}

const plans = (request: TemplatesFixture["request"]) => requestsOf(request, "templates.add.plan");
const applies = (request: TemplatesFixture["request"]) =>
  requestsOf(request, "templates.add.apply").map(([, params]) => params);

async function reviewedUpload(options: Parameters<typeof mountUpload>[0] = {}) {
  const mounted = mountUpload(options);
  await mounted.upload.select(archive());
  expect(mounted.upload.plan()?.planIntegrity).toBe("review-integrity");
  return mounted;
}

function expectClosed(upload: TemplateUpload) {
  expect(upload.filename()).toBeNull();
  expect(upload.plan()).toBeNull();
  expect(upload.message()).toBeNull();
  expect(upload.locked()).toBe(false);
}

describe("Archive import", () => {
  it("asks for the consent of the review, sends it once, and opens the new chat", async () => {
    const planning = createDeferredCore<TemplateAddReviewPlan>();
    const applying = createDeferredCore<unknown>();
    const consent = createDeferredCore<boolean>();
    const reviewed = { ...warned(), skillReviews: [weatherSkillReview] };
    const { upload, request, confirm, navigate, context, roster } = mountUpload({
      plan: () => planning.promise,
      apply: () => applying.promise,
      confirm: () => consent.promise,
    });
    expect(upload.canUpload()).toBe(true);
    void upload.select(archive());
    await waitForSettled(() => expect(plans(request)).toHaveLength(1));
    expect(plans(request)[0]?.[1]).toEqual({ source: { kind: "upload", archiveBase64: "YQ==" } });
    expect(upload.filename()).toBe("example.tgz");
    expect(upload.reviewing()).toBe(true);
    expect(upload.locked()).toBe(false);
    expect(upload.closeLabel()).toBe("Cancel");
    planning.resolve(reviewed);
    await waitForSettled(() => expect(upload.plan()).not.toBeNull());

    void upload.install();
    void upload.install();
    await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
    const [options] = confirm.mock.calls[0]!;
    expect(options).toMatchObject({
      title: "Import Example briefing?",
      message: "Package warning",
      confirmLabel: "Import",
      requiredAcknowledgement: expect.stringMatching(/\S/u),
    });
    expect(options.details).toMatch(/@example\/weather[^]*Skill warning/u);
    expect(options.canConfirm!()).toBe(true);
    expect(upload.locked()).toBe(true);
    upload.close();
    expect(upload.plan()).not.toBeNull();
    expect(applies(request)).toHaveLength(0);

    consent.resolve(true);
    await waitForSettled(() => expect(applies(request)).toHaveLength(1));
    expect(upload.importing()).toBe(true);
    expect(applies(request)[0]).toMatchObject({
      source: { kind: "upload", archiveBase64: "YQ==" },
      planIntegrity: "review-integrity",
      acknowledgeClawHubRisk: true,
      acknowledgeSkillWarnings: [
        { actionId: "skill:@example/weather", reviewToken: "review", acknowledgeRiskWarning: true },
      ],
    });
    void upload.select(archive("other.tgz"));
    expect(upload.filename()).toBe("example.tgz");

    const refreshing = createDeferredCore<unknown>();
    roster.mockReturnValue(refreshing.promise);
    applying.resolve({ status: "complete", agentId: "example", sessionKey: "agent:example:main" });
    await nextTurn();
    expect(navigate).not.toHaveBeenCalledWith("chat", expect.anything());
    expect(upload.locked()).toBe(true);
    refreshing.resolve({
      defaultId: "harbor",
      mainKey: "main",
      scope: "per-sender",
      agents: [{ id: "harbor" }, { id: "example", name: "Example briefing" }],
    });
    await waitForSettled(() =>
      expect(navigate).toHaveBeenCalledWith(
        "chat",
        expect.objectContaining({ pathname: "/chat/example" }),
      ),
    );
    expectClosed(upload);
    expect(context.agentSelection.state.selectedId).toBe("example");
    expect(context.gateway.setSessionKey).toHaveBeenCalledWith("agent:example:main");
  });

  it("imports without a question when nothing needs consent", async () => {
    const { upload, request, confirm, addAgent } = await reviewedUpload();
    addAgent("example");
    await upload.install();
    expect(confirm).not.toHaveBeenCalled();
    expect(applies(request)).toHaveLength(1);
    expect(applies(request)[0]).not.toHaveProperty("acknowledgeClawHubRisk");
    expectClosed(upload);
  });

  it.each([false, true])(
    "keeps the new chat reachable (late first reply: %s)",
    async (greetingPending) => {
      const { upload, request, navigate, addAgent } = await reviewedUpload({
        apply: () => ({
          status: "complete",
          ...(greetingPending ? { greetingPending } : {}),
          agentId: "example-2",
          sessionKey: "agent:example-2:welcome",
        }),
      });
      await upload.install();
      expect(upload.message()).toEqual(
        greetingPending
          ? {
              tone: "info",
              text: "Your agent was added. Its first reply is taking longer than usual.",
            }
          : {
              tone: "danger",
              text: "The agent was added, but its chat didn’t open. Select Retry opening chat.",
            },
      );
      expect(upload.plan()).toBeNull();
      expect(upload.canChooseAgain()).toBe(false);
      expect(navigate).not.toHaveBeenCalledWith("chat", expect.anything());
      const chat = upload.chat()!;
      expect(chat.label).toBe(greetingPending ? "Open chat" : "Retry opening chat");
      addAgent("example-2");
      chat.open();
      await waitForSettled(() =>
        expect(navigate).toHaveBeenCalledWith(
          "chat",
          expect.objectContaining({ pathname: "/chat/example-2/welcome" }),
        ),
      );
      expect(applies(request)).toHaveLength(1);
      expectClosed(upload);
    },
  );

  it("cancels a pending review and ignores its late result", async () => {
    const planning = createDeferredCore<TemplateAddReviewPlan>();
    const { upload, request } = mountUpload({ plan: () => planning.promise });
    void upload.select(archive());
    await waitForSettled(() => expect(plans(request)).toHaveLength(1));
    upload.close();
    planning.resolve(reviewPlan());
    await nextTurn();
    expectClosed(upload);
    await upload.install();
    expect(applies(request)).toHaveLength(0);
  });

  it.each([
    ["another file type", archive("wrong.txt")],
    ["an empty file", archive("example.tgz", "")],
    ["a file over 1 MiB", archive("example.TGZ", "a".repeat(1024 * 1024 + 1))],
  ])("refuses %s without sending it", async (_reason, file) => {
    const { upload, request } = mountUpload();
    await upload.select(file);
    expect(upload.message()).toEqual({ tone: "danger", text: expect.stringContaining(".tgz") });
    expect(upload.canChooseAgain()).toBe(true);
    expect(upload.closeLabel()).toBe("Close");
    expect(upload.plan()).toBeNull();
    expect(plans(request)).toHaveLength(0);
  });

  it("does not offer an import that the gateway blocks", async () => {
    const { upload, request } = mountUpload({
      plan: () =>
        reviewPlan({
          blockers: [
            { code: "blocked", path: "plugins.research", message: "The plugin is blocked." },
            { code: "blocked", path: "skills.x", message: "The skill is blocked." },
          ],
        }),
    });
    await upload.select(archive());
    expect(upload.message()?.text).toBe("The plugin is blocked.\nThe skill is blocked.");
    expect(upload.canChooseAgain()).toBe(true);
    expect(upload.plan()).toBeNull();
    await upload.install();
    expect(applies(request)).toHaveLength(0);
  });

  it.each([
    ["another operation", { operation: "update" }],
    ["no integrity", { planIntegrity: "" }],
    ["no files", { reviewFiles: undefined }],
  ])("refuses a plan with %s", async (_reason, patch) => {
    const { upload } = mountUpload({ plan: () => ({ ...reviewPlan(), ...patch }) });
    await upload.select(archive());
    expect(upload.plan()).toBeNull();
    expect(upload.message()?.tone).toBe("danger");
  });

  it("offers no second import after one with an unknown outcome", async () => {
    const { upload, request } = await reviewedUpload({
      apply: () => {
        throw new Error("Connection lost after submission");
      },
    });
    await upload.install();
    expect(upload.message()?.text).toContain("Connection lost");
    expect(upload.canChooseAgain()).toBe(false);
    expect(upload.plan()).toBeNull();
    await upload.install();
    expect(applies(request)).toHaveLength(1);
  });

  it("reports an import that did not finish", async () => {
    const { upload } = await reviewedUpload({
      apply: () => ({
        status: "partial",
        agentId: "example",
        error: { code: "x", message: "A plugin could not be installed." },
      }),
    });
    await upload.install();
    expect(upload.message()).toEqual({ tone: "danger", text: "A plugin could not be installed." });
    expect(upload.chat()).toBeNull();
  });

  it("does not import without consent", async () => {
    const { upload, request } = await reviewedUpload({
      plan: warned,
      confirm: () => Promise.resolve(false),
    });
    await upload.install();
    expect(applies(request)).toHaveLength(0);
    expect(upload.plan()).not.toBeNull();
    expect(upload.locked()).toBe(false);
  });

  it.each(["connection", "permission", "page"])(
    "does not import when the %s ends during the question",
    async (change) => {
      const consent = createDeferredCore<boolean>();
      const mounted = await reviewedUpload({ plan: warned, confirm: () => consent.promise });
      const { upload, request, confirm } = mounted;
      const installing = upload.install();
      await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
      const [options] = confirm.mock.calls[0]!;
      if (change === "connection") {
        mounted.setPhase("reconnecting");
      } else if (change === "permission") {
        const { hello } = mounted.context.gateway.snapshot;
        mounted.publish({
          hello: { ...hello!, auth: { ...hello!.auth!, scopes: ["operator.read"] } },
        });
        flush();
      } else {
        mounted.unmount();
      }
      expect(options.canConfirm!()).toBe(false);
      if (change !== "permission") {
        expect(options.signal!.aborted).toBe(true);
        expectClosed(upload);
      }
      consent.resolve(true);
      await installing;
      expect(applies(request)).toHaveLength(0);
    },
  );

  it("clears everything for another Gateway identity", async () => {
    const { upload, setRecoveryScope } = await reviewedUpload();
    setRecoveryScope("another-principal");
    flush();
    expectClosed(upload);
  });

  it("does nothing without the permission to add agents", async () => {
    const { upload, request, publish, context } = mountUpload();
    const { hello } = context.gateway.snapshot;
    publish({ hello: { ...hello!, auth: { ...hello!.auth!, scopes: ["operator.read"] } } });
    expect(upload.canUpload()).toBe(false);
    await upload.select(archive());
    expectClosed(upload);
    expect(plans(request)).toHaveLength(0);
  });
});
