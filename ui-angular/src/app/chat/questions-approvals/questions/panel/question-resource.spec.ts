import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { QuestionResourceActionResult } from "@openclaw/gateway-protocol/question-resource";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { QuestionPanelQuestion } from "@ui/pages/chat/components/chat-question-types.ts";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { createQuestionResource, type QuestionResourceRequest } from "./question-resource";

const preview: QuestionPanelQuestion = {
  questionId: "part",
  header: "Part",
  question: "Choose a part",
  options: [
    {
      label: "Bracket",
      preview: { type: "resource_link", name: "Bracket", uri: "parts://bracket" },
    },
  ],
  resource: { viewId: "form-view", selection: "explicit" },
};
const uploads: QuestionPanelQuestion = {
  ...preview,
  options: [],
  resource: { viewId: "form-view", selection: "explicit", userOptions: { kind: "file" } },
};

function notes(): File {
  const file = new File(["example"], "notes.txt", { type: "text/plain" });
  file.arrayBuffer = async () => new TextEncoder().encode("example").buffer;
  return file;
}

function mount(
  question: QuestionPanelQuestion,
  overrides: Partial<QuestionResourceRequest> = {},
  preparePreview?: () => Promise<unknown>,
) {
  const send = vi.fn<RequestHandler>();
  const gateway = createGatewayFixture({
    client: gatewayClient(send),
    hello: {
      ...gatewayHello(["mcp.app.formResource"]),
      policy: { attachments: { maxBytes: 1024, maxImageBytes: 1024 }, maxPayload: 1024 * 1024 },
    },
  });
  // SAFETY: a resource reads the gateway, and the config only to see that uploads are on.
  const context = { gateway: gateway.gateway } as unknown as ApplicationContext;
  const selections = vi.fn();
  const request = signal<QuestionResourceRequest | null>({
    question,
    requestId: "question-request",
    sessionKey: "agent:main:main",
    agentId: "main",
    selected: new Set<string>(),
    disabled: false,
    onSelection: (values) => {
      selections(values);
      update({ selected: new Set(values) });
    },
    ...overrides,
  });
  function update(patch: Partial<QuestionResourceRequest>) {
    request.update((current) => current && { ...current, ...patch });
    TestBed.tick();
  }
  const page = createPageInjector();
  const resource = runInInjectionContext(page, () =>
    createQuestionResource({ request, context, preparePreview }),
  );
  TestBed.tick();
  const view = () => {
    const current = resource.view();
    if (!current) {
      throw new Error("The question asks for no resource");
    }
    return current;
  };
  return { page, gateway, resource, request, send, selections, update, view };
}

/** Port of ui/src/pages/chat/components/chat-question-resource.test.tsx. */
describe("question resource", () => {
  it("is nothing without a view of a plugin", () => {
    const { resource, request } = mount({ ...preview, resource: undefined });
    expect(resource.view()).toBeNull();
    request.set(null);
    expect(resource.view()).toBeNull();
  });

  it("opens the view that a plugin gives, once what shows it is loaded", async () => {
    const prepared = Promise.withResolvers<void>();
    const { resource, send, view } = mount(preview, {}, () => prepared.promise);
    send.mockResolvedValue({ preview: { viewId: "preview-view" } });
    expect(view().previews).toEqual([{ index: 0, label: "Preview resource: Bracket" }]);
    const shown = resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send).toHaveBeenCalledWith(
      "mcp.app.formResource",
      {
        sessionKey: "agent:main:main",
        agentId: "main",
        viewId: "form-view",
        requestId: "question-request",
        questionId: "part",
        action: "preview",
        optionIndex: 0,
      },
      { signal: expect.any(AbortSignal) },
    );
    expect(view()).toMatchObject({ busy: true, preview: undefined, status: "Loading…" });
    prepared.resolve();
    await shown;
    expect(view()).toMatchObject({
      busy: false,
      preview: { kind: "view", sessionKey: "agent:main:main", viewId: "preview-view" },
    });
  });

  it("shows contents without a view, and only pictures that are safe to show", async () => {
    const { resource, send, view } = mount(preview);
    send.mockResolvedValue({
      preview: {
        contents: [
          { text: "First" },
          { text: "Second" },
          { mimeType: "image/png", blob: "aW1hZ2U=" },
          { mimeType: "text/html", blob: "PGI+" },
        ],
      },
    });
    await resource.showPreview(0);
    expect(view().preview).toEqual({
      kind: "contents",
      text: "First\nSecond\n\n",
      images: ["data:image/png;base64,aW1hZ2U="],
    });
  });

  it("selects uploaded files and follows the selection", async () => {
    const { resource, send, selections, view, update } = mount(uploads);
    send.mockResolvedValue({ resources: [{ uri: "parts://notes", name: "notes.txt" }] });
    await resource.upload([notes()]);
    expect(send).toHaveBeenCalledWith(
      "mcp.app.formResource",
      expect.objectContaining({
        action: "upload",
        files: [{ name: "notes.txt", mimeType: "text/plain", content: "ZXhhbXBsZQ==" }],
      }),
      { signal: expect.any(AbortSignal) },
    );
    expect(selections).toHaveBeenCalledWith(["parts://notes"]);
    expect(view().uploaded).toEqual([{ uri: "parts://notes", name: "notes.txt" }]);

    send.mockResolvedValueOnce({ resources: [{ uri: "parts://notes", name: "updated.txt" }] });
    await resource.upload([notes()]);
    expect(view().uploaded).toEqual([{ uri: "parts://notes", name: "updated.txt" }]);
    send.mockRejectedValueOnce(new Error("Resource upload failed"));
    await resource.upload([notes()]);
    expect(view().error).toBe("Resource upload failed");
    expect(view().uploaded).toHaveLength(1);
    expect(selections).toHaveBeenCalledTimes(2);

    update({ disabled: true });
    resource.remove("parts://notes");
    expect(view()).toMatchObject({ disabled: true, uploaded: [{ name: "updated.txt" }] });
    update({ disabled: false });
    resource.remove("parts://notes");
    expect(selections).toHaveBeenLastCalledWith([]);
    TestBed.tick();
    expect(view().uploaded).toEqual([]);

    await resource.upload([notes()]);
    expect(view().uploaded).toHaveLength(1);
    update({ requestId: "replacement-request" });
    expect(view().uploaded).toEqual([]);
    expect(selections).toHaveBeenCalledTimes(4);
  });

  it("adds files to a choice of several", async () => {
    const { resource, send, selections } = mount(
      { ...uploads, multiSelect: true },
      { selected: new Set(["parts://kept"]) },
    );
    send.mockResolvedValue({
      resources: [
        { uri: "parts://one", name: "one" },
        { uri: "parts://two", name: "two" },
      ],
    });
    await resource.upload([notes(), notes()]);
    expect(selections).toHaveBeenCalledWith(["parts://kept", "parts://one", "parts://two"]);
  });

  it.each([
    { name: "no list", resources: { uri: "parts://one", name: "one" } },
    { name: "more than one for a single choice", resources: [1, 2].map(String) },
    {
      name: "two resources for a single choice",
      resources: [
        { uri: "parts://one", name: "one" },
        { uri: "parts://two", name: "two" },
      ],
    },
  ])("refuses an unexpected answer: $name", async ({ resources }) => {
    const { resource, send, selections, view } = mount(uploads);
    send.mockResolvedValue({ resources });
    await resource.upload([notes()]);
    expect(view().error).toContain("Invalid resource upload");
    expect(selections).not.toHaveBeenCalled();
  });

  it("refuses files above the limits of the gateway before it reads them", async () => {
    const { resource, send, view } = mount(uploads);
    const file = notes();
    const read = vi.spyOn(file, "arrayBuffer");
    Object.defineProperty(file, "size", { value: 4096 });
    await resource.upload([file]);
    expect(send).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(view().error).toBeTruthy();
  });

  it("drops a preview that another state or request has overtaken", async () => {
    const first = Promise.withResolvers<QuestionResourceActionResult>();
    const second = Promise.withResolvers<QuestionResourceActionResult>();
    const current: QuestionResourceActionResult = { preview: { contents: [{ text: "Current" }] } };
    const { resource, send, view, update } = mount(preview);
    send
      .mockResolvedValue(current)
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    void resource.showPreview(0);
    void resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    update({ disabled: true });
    expect(send.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
    first.resolve({ preview: { contents: [{ text: "Retired" }] } });
    update({ disabled: false });
    expect(view().busy).toBe(false);

    const overtaken = resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    update({ requestId: "replacement-request" });
    expect(send.mock.calls[1]?.[2]?.signal?.aborted).toBe(true);
    expect(view().busy).toBe(false);
    await resource.showPreview(0);
    second.reject(new Error("Retired request failed"));
    await overtaken;
    expect(view()).toMatchObject({ error: undefined, preview: { text: "Current" } });
    expect(send.mock.calls[2]?.[1]).toMatchObject({ requestId: "replacement-request" });

    send.mockRejectedValueOnce(new Error("Resource preview failed"));
    await resource.showPreview(0);
    expect(view()).toMatchObject({
      error: "Resource preview failed",
      preview: { text: "Current" },
    });
  });

  it("can be used again after a connection was replaced while it read", async () => {
    const pending = Promise.withResolvers<QuestionResourceActionResult>();
    const { resource, send, view, gateway } = mount(preview);
    send.mockImplementationOnce(() => pending.promise);
    const overtaken = resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(view().busy).toBe(true);
    const next = vi.fn<RequestHandler>(async () => ({ preview: { contents: [{ text: "New" }] } }));
    gateway.publish({ client: gatewayClient(next) });
    pending.resolve({ preview: { contents: [{ text: "Old" }] } });
    await overtaken;
    expect(view()).toMatchObject({ busy: false, preview: undefined, error: undefined });
    await resource.showPreview(0);
    expect(next).toHaveBeenCalledOnce();
    expect(view()).toMatchObject({ preview: { text: "New" } });
  });

  it("ignores an answer that comes after its connection ended", async () => {
    const pending = Promise.withResolvers<QuestionResourceActionResult>();
    const { resource, send, view, gateway } = mount(preview);
    send.mockImplementation(() => pending.promise);
    const running = resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    gateway.publish({ client: null, phase: "reconnecting" });
    pending.resolve({ preview: { contents: [{ text: "Late" }] } });
    await running;
    expect(view()).toMatchObject({ busy: false, preview: undefined });
    await resource.showPreview(0);
    expect(send).toHaveBeenCalledOnce();
  });

  it("ends a running request with the view", async () => {
    const pending = Promise.withResolvers<QuestionResourceActionResult>();
    const { resource, send, view, page } = mount(preview);
    send.mockImplementation(() => pending.promise);
    const running = resource.showPreview(0);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    page.destroy();
    expect(send.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
    pending.resolve({ preview: { contents: [{ text: "Late" }] } });
    await running;
    expect(view().preview).toBeUndefined();
    await resource.showPreview(0);
    expect(send).toHaveBeenCalledOnce();
  });
});
