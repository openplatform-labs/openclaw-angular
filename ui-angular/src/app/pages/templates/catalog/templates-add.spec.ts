import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { addTemplateAgent } from "@ui/pages/agents-home/templates-add-agent.ts";
import { takeCreatedComposer } from "@ui/pages/new-session/creation-composer-registry.ts";
import { gatewayEventFrame } from "@ui/test-helpers/gateway-frames.test-support.ts";
import { describe, expect, it } from "vitest";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import {
  creationRejection,
  mountTemplatesPage,
  nextTurn,
  openTemplates,
  requestsOf,
  workflowOperator,
  type TemplatesFixtureOptions,
} from "./testing/templates-fixture";

type Surface = "card" | "detail";
const source = {
  packageName: workflowOperator.packageName,
  version: workflowOperator.latestVersion,
};
const chatAdd = { mode: "chat", source, agentId: "workflow-operator" };
const sessionKey = "agent:workflow-operator:team-room";
const applied = (request: ReturnType<typeof openTemplates>["request"]) =>
  requestsOf(request, "templates.add.apply").map(([, params]) => params);

/** Add from a card of the catalog, or from the details of the template. */
function openSurface(surface: Surface, options: TemplatesFixtureOptions = {}) {
  const page = openTemplates(
    options,
    surface === "detail" ? workflowOperator.packageName : undefined,
  );
  return {
    ...page,
    canAdd: () => {
      const catalog = page.catalog();
      return surface === "detail"
        ? catalog?.addEnabled() === true
        : catalog?.canAdd() === true && !catalog.applying() && page.names().length > 0;
    },
    add: () => {
      const catalog = page.catalog()!;
      void (surface === "detail" ? catalog.add() : catalog.addEntry(workflowOperator));
    },
  };
}

async function prepareDeferredAdd(surface: Surface) {
  const toasts = installToasts();
  const page = openSurface(surface);
  const original = page.request.getMockImplementation()!;
  const apply = createDeferredCore<unknown>();
  page.request.mockImplementation((method, params, options) => {
    if (method === "templates.add.apply") {
      options?.onSent?.("add-request");
      return apply.promise;
    }
    return original(method, params, options);
  });
  const progress = (
    stage: "agent-admitted" | "agent-ready",
    saved = { agentId: "workflow-operator", sessionKey },
  ) =>
    page.publishEvent(
      gatewayEventFrame("templates.add.progress", { requestId: "add-request", stage, ...saved }),
    );
  await waitForSettled(() => expect(page.canAdd()).toBe(true));
  return { ...page, toasts, apply, progress };
}

describe("Template Add", () => {
  it.each(["resolved", "failed", "disconnected"] as const)(
    "opens the chat of a card at once while the release identity is still loading: %s",
    async (outcome) => {
      const toasts = installToasts();
      const page = openSurface("card", { templatesEnabled: false });
      const original = page.request.getMockImplementation()!;
      const detail = createDeferredCore<unknown>();
      page.request.mockImplementation((method, params, options) =>
        method === "templates.catalog.detail" ? detail.promise : original(method, params, options),
      );
      page.setTemplatesEnabled(true);
      await waitForSettled(() => expect(page.canAdd()).toBe(true));
      page.add();
      page.add();
      expect(page.navigate).toHaveBeenCalledWith("chat", expect.anything());
      expect(page.context.chatSubmissions.creation?.admitted).toBe(false);
      expect(requestsOf(page.request, "templates.catalog.detail")).toHaveLength(1);
      expect(applied(page.request)).toHaveLength(0);
      if (outcome === "disconnected") {
        page.setPhase("reconnecting");
        page.setPhase("connected");
      }
      if (outcome === "failed") {
        detail.reject(new Error("Release unavailable"));
        await waitForSettled(() =>
          expect(toasts().map((toast) => toast.message)).toEqual(["Release unavailable"]),
        );
        expect(page.context.chatSubmissions.creating).toBe(false);
      } else {
        const response = (await original("templates.catalog.detail", {})) as { detail: object };
        detail.resolve({ detail: { ...response.detail, agentId: "declared-agent" } });
        await nextTurn();
        expect(applied(page.request)).toEqual(
          outcome === "resolved" ? [{ ...chatAdd, agentId: "declared-agent" }] : [],
        );
        await waitForSettled(() =>
          expect(toasts().map((toast) => toast.message)).toEqual(
            outcome === "resolved" ? [] : ["Couldn’t add the agent. Try again."],
          ),
        );
      }
      expect(requestsOf(page.request, "templates.add.plan")).toHaveLength(0);
    },
  );

  it.each(["card", "detail"] as const)(
    "sends one plan-free %s Add for repeated clicks and opens the pending chat before setup settles",
    async (surface) => {
      const apply = createDeferredCore();
      const page = openSurface(surface, { applyWait: apply.promise });
      await waitForSettled(() => expect(page.canAdd()).toBe(true));
      page.add();
      page.add();
      await waitForSettled(() => expect(applied(page.request)).toEqual([chatAdd]));
      expect(requestsOf(page.request, "templates.add.plan")).toHaveLength(0);
      expect(page.catalog()?.consentWarning()).toBeNull();
      expect(page.catalog()?.addingPackageName()).toBe(workflowOperator.packageName);
      expect(page.navigate).toHaveBeenCalledWith(
        "chat",
        expect.objectContaining({ pathname: "/chat/workflow-operator" }),
      );
      const { context } = page;
      expect(context.agents.state.pendingAgent).toMatchObject({
        id: "workflow-operator",
        name: "Workflow Operator",
      });
      expect(context.chatSubmissions.creation).toEqual({ sessionKey, admitted: false });
      context.chatSubmissions
        .readCreate()!
        .composer!.setMessage("Keep this draft while the Template is added");
      page.add();
      expect(applied(page.request)).toHaveLength(1);
      if (surface === "card") {
        expect(requestsOf(page.request, "templates.catalog.detail")).toHaveLength(1);
        expect(page.navigate).not.toHaveBeenCalledWith("templates", expect.anything());
      }
      apply.resolve();
      await waitForSettled(() => expect(context.chatSubmissions.creating).toBe(false));
      expect(context.agents.state.pendingAgent).toBeUndefined();
      const transfer = takeCreatedComposer(context, sessionKey, context.gateway.snapshot.client);
      expect(transfer?.draft).toBe("Keep this draft while the Template is added");
      transfer?.complete();
      expect(page.navigate.mock.calls.filter(([route]) => route === "chat")).toHaveLength(1);
    },
  );

  it.each(["card", "detail"] as const)(
    "returns a rolled-back %s Add to the catalog with one toast and no agent or chat",
    async (surface) => {
      const page = await prepareDeferredAdd(surface);
      const { context } = page;
      const origin = context.router.getState().location;
      page.add();
      await waitForSettled(() => expect(applied(page.request)).toHaveLength(1));
      page.progress("agent-admitted");
      const roster = () => context.agents.state.agentsList?.agents.map((agent) => agent.id);
      expect(roster()).toContain("workflow-operator");
      page.apply.reject(creationRejection("ClawHub could not deliver this Template."));
      await waitForSettled(() => expect(page.toasts()).toHaveLength(1));
      expect(page.toasts()[0]).toMatchObject({
        severity: "error",
        message: "ClawHub could not deliver this Template.",
      });
      expect(page.replace).toHaveBeenCalledWith("templates", origin);
      expect(context.router.getState().location.pathname).toBe(origin.pathname);
      expect(context.agents.state.pendingAgent).toBeUndefined();
      expect(context.chatSubmissions.creating).toBe(false);
      expect(context.chatSubmissions.creationFor(sessionKey)).toBeUndefined();
      expect(
        takeCreatedComposer(context, sessionKey, context.gateway.snapshot.client),
      ).toBeUndefined();
      await waitForSettled(() => expect(roster()).not.toContain("workflow-operator"));
      await waitForSettled(() => expect(page.canAdd()).toBe(true));
      expect(applied(page.request)).toHaveLength(1);
    },
  );

  it.each(["error", "early", "late", "new visit", "new Gateway"])(
    "opens the catalog again after Add: %s",
    async (timing) => {
      const toasts = installToasts();
      const page = openTemplates({ riskConsentRequired: timing !== "error" });
      const { context, request } = page;
      await waitForSettled(() => expect(page.names()).toHaveLength(1));
      if (timing === "late") {
        page.unmount();
      }
      if (timing === "error") {
        const original = request.getMockImplementation()!;
        request.mockImplementation((method, params, options) =>
          method === "templates.add.apply"
            ? Promise.reject(creationRejection("ClawHub could not deliver this Template."))
            : original(method, params, options),
        );
      }
      await addTemplateAgent(
        context,
        { entry: workflowOperator, source, agentId: "workflow-operator" },
        false,
      );
      if (timing !== "late") {
        page.unmount();
      }
      if (timing === "new visit") {
        context.navigate("chat", { pathname: "/chat" });
        context.navigate("templates", { pathname: "/templates" });
      } else if (timing === "new Gateway") {
        page.setRecoveryScope("another-gateway-identity");
      }
      const reopened = mountTemplatesPage(context);
      if (timing === "early" || timing === "late") {
        await waitForSettled(() =>
          expect(reopened.catalog()?.consentWarning()).toBe(
            "Review this ClawHub release before adding it.",
          ),
        );
      } else {
        await waitForSettled(() => expect(reopened.names()).toHaveLength(1));
        expect(reopened.catalog()?.consentWarning()).toBeNull();
      }
      expect(applied(request)).toEqual([chatAdd]);
      expect(toasts().map((toast) => toast.message)).toEqual(
        timing === "error" ? ["ClawHub could not deliver this Template."] : [],
      );
    },
  );

  it.each(["card", "detail"] as const)(
    "asks about a flagged %s release and applies once for a repeated confirmation",
    async (surface) => {
      const page = openSurface(surface, { riskConsentRequired: true });
      await waitForSettled(() => expect(page.canAdd()).toBe(true));
      const { context } = page;
      const origin = context.router.getState().location;
      page.add();
      await waitForSettled(() => expect(page.catalog()?.consentWarning()).toBeTruthy());
      expect(applied(page.request)).toEqual([chatAdd]);
      expect(page.replace).toHaveBeenCalledWith("templates", origin);
      expect(context.chatSubmissions.creating).toBe(false);
      expect(context.agents.state.pendingAgent).toBeUndefined();
      expect(page.catalog()!.addEnabled()).toBe(false);
      void page.catalog()!.confirmConsent();
      void page.catalog()!.confirmConsent();
      await waitForSettled(() => expect(applied(page.request)).toHaveLength(2));
      expect(applied(page.request)[1]).toEqual({ ...chatAdd, acknowledgeClawHubRisk: true });
      await waitForSettled(() => expect(context.chatSubmissions.creating).toBe(false));
      expect(page.navigate.mock.calls.filter(([route]) => route === "chat")).toHaveLength(2);
      expect(applied(page.request)).toHaveLength(2);
    },
  );

  it.each([false, true])(
    "keeps a setup that stopped recoverable, and tells only a user who left the chat (away=%s)",
    async (away) => {
      const message = "Template setup was interrupted.";
      const page = await prepareDeferredAdd("detail");
      const { context } = page;
      page.add();
      const composer = context.chatSubmissions.readCreate()!.composer!;
      const saved = {
        agentId: "workflow-operator-2",
        sessionKey: "agent:workflow-operator-2:team-room",
      };
      page.progress("agent-admitted", saved);
      if (away) {
        context.navigate("templates", { pathname: "/templates" });
      }
      const destination = context.router.getState().location.pathname;
      page.apply.resolve({
        ...saved,
        status: "partial",
        agentRetained: true,
        initializationPending: true,
        readiness: { ready: false },
        error: { code: "SETUP_FAILED", message },
      });
      await waitForSettled(() =>
        expect(composer.recovery).toMatchObject({ label: "Retry setup", pending: false }),
      );
      expect(composer.acceptedSessionKey).toBe(saved.sessionKey);
      await waitForSettled(() =>
        expect(page.toasts()).toEqual(
          away ? [expect.objectContaining({ message, severity: "warning" })] : [],
        ),
      );
      expect(page.toasts()[0]?.durationMs).toBeUndefined();
      expect(context.router.getState().location.pathname).toBe(destination);
      expect(applied(page.request)).toHaveLength(1);
    },
  );

  it("isolates a successor's pending chat from the late result of a disconnected Add", async () => {
    const toasts = installToasts();
    const page = openSurface("detail");
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    const original = page.request.getMockImplementation()!;
    const oldApply = createDeferredCore<unknown>();
    const newApply = createDeferredCore<unknown>();
    let applications = 0;
    page.request.mockImplementation((method, params, options) =>
      method === "templates.add.apply"
        ? applications++ === 0
          ? oldApply.promise
          : newApply.promise
        : original(method, params, options),
    );
    const { chatSubmissions, agents } = page.context;
    const complete = {
      agentId: "workflow-operator",
      sessionKey,
      status: "complete",
      readiness: { ready: true },
    };
    page.add();
    const oldCreation = chatSubmissions.creation;
    page.setPhase("reconnecting");
    page.setPhase("connected");
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    page.add();
    const successor = chatSubmissions.creation;
    expect(successor).not.toBe(oldCreation);
    oldApply.resolve(complete);
    await nextTurn();
    expect(chatSubmissions.creation).toBe(successor);
    expect(successor?.admitted).toBe(false);
    expect(agents.state.pendingAgent?.id).toBe("workflow-operator");
    expect(page.navigate.mock.calls.filter(([route]) => route === "chat")).toHaveLength(2);
    newApply.resolve(complete);
    await waitForSettled(() => expect(chatSubmissions.creating).toBe(false));
    expect(successor?.admitted).toBe(true);
    expect(applications).toBe(2);
    await waitForSettled(() =>
      expect(toasts().map((toast) => toast.message)).toEqual([
        "Couldn’t add the agent. Try again.",
      ]),
    );
  });

  it("opens the created chat without waiting for the roster", async () => {
    const page = openSurface("detail");
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    const original = page.request.getMockImplementation()!;
    page.request.mockImplementation((method, params, options) => {
      if (method === "agents.list") {
        throw new Error("Roster unavailable");
      }
      return original(method, params, options);
    });
    page.add();
    await waitForSettled(() => expect(page.context.chatSubmissions.creating).toBe(false));
    expect(page.context.agentSelection.state.selectedId).toBe("workflow-operator");
    expect(applied(page.request)).toHaveLength(1);
  });

  it.each(["agent-kept", "request-lost"] as const)(
    "reports an Add that did not roll back and keeps only an admitted chat: %s",
    async (stage) => {
      const page = await prepareDeferredAdd("detail");
      const { context } = page;
      const origin = context.router.getState().location;
      page.add();
      context.chatSubmissions.readCreate()!.composer!.setMessage("My next step");
      if (stage === "agent-kept") {
        page.progress("agent-ready");
        expect(context.chatSubmissions.creating).toBe(false);
        page.apply.resolve({
          agentId: "workflow-operator",
          sessionKey,
          status: "partial",
          agentRetained: true,
          readiness: { ready: false },
          error: { code: "SETUP_FAILED", message: "Dependency setup failed" },
        });
      } else {
        page.apply.reject(new Error("Dependency setup failed"));
      }
      await waitForSettled(() =>
        expect(page.toasts()).toMatchObject([
          {
            message: "Dependency setup failed",
            severity: stage === "agent-kept" ? "warning" : "error",
          },
        ]),
      );
      expect(context.agents.state.pendingAgent).toBeUndefined();
      expect(context.chatSubmissions.creating).toBe(false);
      if (stage === "agent-kept") {
        expect(page.replace).not.toHaveBeenCalled();
        expect(context.router.getState().location.pathname).toBe("/chat/workflow-operator");
        const transfer = takeCreatedComposer(context, sessionKey, context.gateway.snapshot.client);
        expect(transfer?.draft).toBe("My next step");
        transfer?.complete();
      } else {
        expect(page.replace).toHaveBeenCalledWith("templates", origin);
      }
      expect(applied(page.request)).toHaveLength(1);
    },
  );

  it("keeps a running Add across package addresses without taking the navigation back", async () => {
    const apply = createDeferredCore();
    const page = openSurface("detail", { applyWait: apply.promise });
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    page.add();
    page.openPackage("@openclaw/another-template");
    await waitForSettled(() => expect(page.catalog()?.detailRead().status).toBe("error"));
    page.openPackage(workflowOperator.packageName);
    await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
    expect(page.canAdd()).toBe(false);
    const { location } = page.context.router.getState();
    apply.resolve();
    await waitForSettled(() => expect(page.context.chatSubmissions.creating).toBe(false));
    expect(page.context.agents.state.pendingAgent).toBeUndefined();
    expect(page.context.router.getState().location).toBe(location);
    expect(page.replace).not.toHaveBeenCalled();
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    expect(applied(page.request)).toHaveLength(1);
  });

  it("keeps the selected template on the same address and clears it with another package", async () => {
    const page = openSurface("detail");
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    const detail = page.catalog()!.detail();
    page.openPackage(workflowOperator.packageName);
    flush();
    expect(page.catalog()!.detail()).toBe(detail);
    expect(requestsOf(page.request, "templates.catalog.detail")).toHaveLength(1);
    page.openPackage("@openclaw/another-template");
    await waitForSettled(() =>
      expect(requestsOf(page.request, "templates.catalog.detail").at(-1)?.[1]).toEqual({
        packageName: "@openclaw/another-template",
      }),
    );
    expect(page.catalog()!.detail()).toBeNull();
    expect(page.catalog()!.selected()).toBeNull();
  });

  it("keeps a dismissed warning closed when the catalog comes back on the same visit", async () => {
    const page = openSurface("card", { riskConsentRequired: true });
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    page.add();
    await waitForSettled(() => expect(page.catalog()?.consentWarning()).toBeTruthy());
    page.catalog()!.cancelConsent();
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    page.setTemplatesEnabled(false);
    flush();
    expect(page.catalog()).toBeNull();
    page.setTemplatesEnabled(true);
    await waitForSettled(() => expect(page.canAdd()).toBe(true));
    expect(page.catalog()!.consentWarning()).toBeNull();
    expect(applied(page.request)).toHaveLength(1);
    page.add();
    await waitForSettled(() => expect(page.catalog()?.consentWarning()).toBeTruthy());
    expect(applied(page.request)).toEqual([chatAdd, chatAdd]);
  });
});
