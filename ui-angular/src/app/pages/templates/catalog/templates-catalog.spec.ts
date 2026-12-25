import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { describe, expect, it, vi } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  nextTurn,
  openTemplates,
  requestsOf,
  workflowOperator,
  type TemplatesFixture,
  type TemplatesFixtureOptions,
} from "./testing/templates-fixture";

const openDetail = (options: TemplatesFixtureOptions = {}) =>
  openTemplates(options, workflowOperator.packageName);

function mockDetailReads(request: TemplatesFixture["request"]) {
  const original = request.getMockImplementation()!;
  const read = vi.fn(original);
  request.mockImplementation((method, params, options) =>
    method === "templates.catalog.detail"
      ? read(method, params, options)
      : original(method, params, options),
  );
  return { read, original };
}

async function loadedDetail(options: TemplatesFixtureOptions = {}) {
  const page = openDetail(options);
  await waitForSettled(() => expect(page.catalog()?.addEnabled()).toBe(true));
  return { ...page, model: page.catalog()! };
}

describe("Template details", () => {
  it.each([undefined, workflowOperator.latestVersion])(
    "loads contents without a search and pins Add to the resolved release (version: %s)",
    async (version) => {
      const page = openTemplates({ templatesEnabled: false }, workflowOperator.packageName);
      page.openPackage(workflowOperator.packageName, version);
      page.setTemplatesEnabled(true);
      await waitForSettled(() => expect(page.catalog()?.addEnabled()).toBe(true));
      expect(requestsOf(page.request, "templates.catalog.detail")).toEqual([
        [
          "templates.catalog.detail",
          { packageName: workflowOperator.packageName, ...(version ? { version } : {}) },
        ],
      ]);
      expect(requestsOf(page.request, "templates.catalog.search")).toHaveLength(0);
      expect(requestsOf(page.request, "templates.add.apply")).toHaveLength(0);
      void page.catalog()!.add();
      await vi.waitFor(() => expect(page.navigate).toHaveBeenCalledWith("chat", expect.anything()));
      expect(page.request).toHaveBeenCalledWith(
        "templates.add.apply",
        {
          mode: "chat",
          source: {
            packageName: workflowOperator.packageName,
            version: workflowOperator.latestVersion,
          },
          agentId: "workflow-operator",
        },
        expect.objectContaining({ onSent: expect.any(Function) }),
      );
      expect(requestsOf(page.request, "templates.add.plan")).toHaveLength(0);
    },
  );

  it("retries a failed read of the same package", async () => {
    const page = openTemplates({ templatesEnabled: false }, workflowOperator.packageName);
    const { read, original } = mockDetailReads(page.request);
    const pending = createDeferredCore<unknown>();
    const recovered = createDeferredCore<unknown>();
    read.mockReturnValueOnce(pending.promise).mockReturnValue(recovered.promise);
    page.setTemplatesEnabled(true);
    await waitForSettled(() => expect(read).toHaveBeenCalledTimes(1));
    const catalog = page.catalog()!;
    expect(catalog.detailRead()).toEqual({ status: "loading" });
    expect(catalog.addEnabled()).toBe(false);
    pending.reject(new Error("Catalog temporarily unavailable"));
    await waitForSettled(() =>
      expect(catalog.detailRead()).toEqual({
        status: "error",
        message: "Catalog temporarily unavailable",
      }),
    );
    catalog.retryDetail();
    expect(read).toHaveBeenCalledTimes(2);
    expect(catalog.detailRead()).toEqual({ status: "loading" });
    recovered.resolve(await original("templates.catalog.detail", {}));
    await waitForSettled(() => expect(catalog.detail()?.version).toBe("1.2.0"));
    expect(catalog.addEnabled()).toBe(true);
  });

  it("retires a pending reply when the package in the address changes", async () => {
    const page = openTemplates({ templatesEnabled: false }, workflowOperator.packageName);
    const original = page.request.getMockImplementation()!;
    const retired = createDeferredCore<unknown>();
    page.request.mockImplementation((method, params, options) =>
      method === "templates.catalog.detail" &&
      params &&
      typeof params === "object" &&
      Reflect.get(params, "packageName") === workflowOperator.packageName
        ? retired.promise
        : original(method, params, options),
    );
    page.setTemplatesEnabled(true);
    await waitForSettled(() =>
      expect(requestsOf(page.request, "templates.catalog.detail")).toHaveLength(1),
    );
    page.openPackage("@openclaw/missing");
    await waitForSettled(() => expect(page.catalog()!.detailRead().status).toBe("error"));
    const failure = page.catalog()!.detailRead();
    retired.resolve(await original("templates.catalog.detail", {}));
    await nextTurn();
    flush();
    expect(page.catalog()!.detailRead()).toEqual(failure);
    expect(page.catalog()!.detail()).toBeNull();
    expect(page.catalog()!.addEnabled()).toBe(false);
    expect(requestsOf(page.request, "templates.catalog.detail")).toHaveLength(2);
  });

  it("keeps the contents while disconnected, reads them again, and ignores the retired reply", async () => {
    const { model, request, setPhase } = await loadedDetail();
    const { read, original } = mockDetailReads(request);
    const stale = createDeferredCore<unknown>();
    read.mockReturnValueOnce(stale.promise);
    setPhase("reconnecting");
    expect(model.detail()).not.toBeNull();
    expect(model.addEnabled()).toBe(false);
    setPhase("connected");
    expect(read).toHaveBeenCalledTimes(1);
    expect(model.detailRead()).toEqual({ status: "loading" });
    expect(model.detail()).toBeNull();
    setPhase("reconnecting");
    expect(model.detailRead()).toEqual({ status: "idle" });
    setPhase("connected");
    await waitForSettled(() => expect(model.detailRead()).toEqual({ status: "ready" }));
    const response = (await original("templates.catalog.detail", {})) as {
      detail: Record<string, unknown>;
    };
    stale.resolve({ detail: { ...response.detail, version: "9.9.9" } });
    await nextTurn();
    expect(model.detail()?.version).toBe("1.2.0");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("does not allow Add after a failed refresh, and hides error codes", async () => {
    const { model, request, setPhase } = await loadedDetail();
    const { read } = mockDetailReads(request);
    read.mockImplementationOnce(() => {
      throw gatewayRequestError("INVALID_REQUEST", "Detail temporarily unavailable");
    });
    setPhase("reconnecting");
    setPhase("connected");
    await waitForSettled(() => expect(model.detailRead().status).toBe("error"));
    expect(model.detailRead()).toEqual({
      status: "error",
      message: "Detail temporarily unavailable",
    });
    expect(model.addEnabled()).toBe(false);
    model.retryDetail();
    await waitForSettled(() => expect(model.addEnabled()).toBe(true));
  });

  it.each([
    ["another package", { packageName: "@openclaw/impostor" }],
    ["a package that is not public", { channel: "private" }],
    ["no contents", { contents: undefined }],
  ])("refuses a reply with %s", async (_reason, patch) => {
    const page = openTemplates({ templatesEnabled: false }, workflowOperator.packageName);
    const { read, original } = mockDetailReads(page.request);
    const response = (await original("templates.catalog.detail", {})) as { detail: object };
    read.mockResolvedValue({ detail: { ...response.detail, ...patch } });
    page.setTemplatesEnabled(true);
    await waitForSettled(() => expect(page.catalog()?.detailRead().status).toBe("error"));
    expect(page.catalog()!.detail()).toBeNull();
    expect(page.catalog()!.addEnabled()).toBe(false);
  });

  it("releases a closed preview at once and isolates its replacement", async () => {
    const { model, request } = await loadedDetail();
    const retired = createDeferredCore<unknown>();
    request.mockReturnValueOnce(retired.promise);
    void model.openPreview("skill", "@openclaw/research");
    expect(model.preview()?.document).toEqual({ status: "loading" });
    model.closePreview();
    expect(model.preview()).toBeNull();

    const replacement = createDeferredCore<unknown>();
    request.mockReturnValueOnce(replacement.promise);
    void model.openPreview("skill", "@openclaw/research");
    retired.resolve({ preview: { kind: "skill", name: "@openclaw/research", content: "Retired" } });
    await nextTurn();
    expect(model.preview()?.document).toEqual({ status: "loading" });
    replacement.resolve({
      preview: { kind: "skill", name: "@openclaw/research", content: "Current preview" },
    });
    await waitForSettled(() =>
      expect(model.preview()?.document).toEqual({ status: "ready", content: "Current preview" }),
    );
    expect(request).toHaveBeenLastCalledWith("templates.catalog.preview", {
      packageName: workflowOperator.packageName,
      version: "1.2.0",
      kind: "skill",
      name: "@openclaw/research",
    });
  });

  it("closes a preview with the connection and reports a failed one", async () => {
    const { model, request, setPhase } = await loadedDetail();
    request.mockRejectedValueOnce(new Error("Archive unavailable"));
    await model.openPreview("instruction", "AGENTS.md");
    expect(model.preview()?.document).toEqual({
      status: "error",
      message: "Archive unavailable",
    });
    setPhase("reconnecting");
    expect(model.preview()).toBeNull();
    await model.openPreview("instruction", "AGENTS.md");
    expect(model.preview()?.document.status).toBe("error");
    await expect(model.readInstruction("SOUL.md")).rejects.toThrow();
  });

  it("does not hand out an instruction read for a template that was left", async () => {
    const { model, request, openPackage } = await loadedDetail();
    const reply = createDeferredCore<unknown>();
    request.mockReturnValueOnce(reply.promise);
    const reading = model.readInstruction("SOUL.md");
    openPackage("@openclaw/missing");
    flush();
    reply.resolve({ preview: { kind: "instruction", name: "SOUL.md", content: "Other owner" } });
    await expect(reading).rejects.toThrow();
  });
});

describe("Plugins of a template", () => {
  const release = {
    name: "@openclaw/workflow-tools",
    kind: "plugin",
    source: "clawhub",
    ref: "@openclaw/workflow-tools",
    version: "1.2.0",
  } as const;
  const listing = (patch: object = {}) => ({
    plugin: {
      catalog: { name: "Workflow Tools", summary: "Runs flows", imageUrl: "https://x.test/i" },
    },
    detail: {
      origin: "clawhub",
      packageName: release.ref,
      selectedRelease: { version: release.version },
      author: { handle: "openclaw", official: true },
      ...patch,
    },
  });

  async function openWith(handlers: Record<string, () => unknown>) {
    const page = openTemplates({ templatesEnabled: false }, workflowOperator.packageName);
    const original = page.request.getMockImplementation()!;
    page.request.mockImplementation((method, params, options) =>
      handlers[method] ? handlers[method]() : original(method, params, options),
    );
    page.setTemplatesEnabled(true);
    await waitForSettled(() => expect(page.catalog()?.detail()).toBeTruthy());
    return { ...page, model: page.catalog()! };
  }

  it("shows the installed release from local facts", async () => {
    const catalogRead = vi.fn(() => listing());
    const { model } = await openWith({
      "plugins.list": () => ({
        plugins: [
          {
            id: "workflow-tools",
            name: "Local tools",
            description: "Installed",
            clawhubPackage: release.ref,
            version: release.version,
            installed: true,
            hasIcon: true,
          },
        ],
        diagnostics: [],
        mutationAllowed: true,
      }),
      "plugins.catalog.get": catalogRead,
    });
    await waitForSettled(() =>
      expect(model.pluginPresentation(release)).toEqual({
        name: "Local tools",
        summary: "Installed",
        installed: true,
        pluginId: "workflow-tools",
      }),
    );
    expect(catalogRead).not.toHaveBeenCalled();
    await expect(
      model.readInstalledPluginPreview(release.ref, release.version),
    ).resolves.toMatchObject({ name: "Workflow Tools", publisher: "openclaw" });
  });

  it("reads the listing of a plugin that is not installed", async () => {
    const reply = createDeferredCore<unknown>();
    const { model, request } = await openWith({ "plugins.catalog.get": () => reply.promise });
    expect(model.pluginPresentation(release)).toBeNull();
    reply.resolve(listing());
    await waitForSettled(() =>
      expect(model.pluginPresentation(release)).toMatchObject({
        name: "Workflow Tools",
        publisherOfficial: true,
      }),
    );
    expect(requestsOf(request, "plugins.catalog.get")[0]?.[1]).toMatchObject({
      id: "ch_QG9wZW5jbGF3L3dvcmtmbG93LXRvb2xz",
      version: "1.2.0",
    });
  });

  it.each([
    ["another package", { packageName: "@evil/workflow-tools" }],
    ["another version", { selectedRelease: { version: "9.0.0" } }],
    ["another catalog", { origin: "bundled" }],
    ["a listing with an error", { remoteError: "offline" }],
  ])("does not present %s as this plugin", async (_reason, patch) => {
    const { model } = await openWith({ "plugins.catalog.get": () => listing(patch) });
    await waitForSettled(() => expect(model.pluginPresentation(release)).toBeUndefined());
  });
});

describe("Leaving the details", () => {
  it("returns to the catalog, but not while an agent is being added", async () => {
    const apply = createDeferredCore();
    const { model, navigate } = await loadedDetail({ applyWait: apply.promise });
    void model.add();
    expect(model.applying()).toBe(true);
    model.back();
    expect(navigate).not.toHaveBeenCalledWith("templates", expect.anything());
    apply.resolve();
    await waitForSettled(() => expect(model.applying()).toBe(false));
    model.back();
    expect(navigate).toHaveBeenLastCalledWith("templates", { pathname: "/templates" });
  });
});
