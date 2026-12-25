import { runInInjectionContext } from "@angular/core";
import type { TerminalGatewayClient } from "@ui/components/terminal/terminal-connection.ts";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { createTerminalPanelUpload } from "./panel-upload";
import type { TerminalController } from "./renderer";

type Reply = { path: string; size: number };

function setup() {
  const paste = vi.fn();
  const uploads: { signal: AbortSignal | undefined; reply: PromiseWithResolvers<Reply> }[] = [];
  // SAFETY: an upload uses only the request method of its client and pastes into its terminal.
  const client = {
    request: (_method: string, _params: unknown, options?: { signal?: AbortSignal }) => {
      const reply = Promise.withResolvers<Reply>();
      uploads.push({ signal: options?.signal, reply });
      return reply.promise;
    },
  } as unknown as TerminalGatewayClient;
  const controller = { terminal: { paste, focus: vi.fn() } } as unknown as TerminalController;
  const tab = { gatewaySessionId: "shell-1", shell: "/bin/zsh", status: "live", controller };
  const setError = vi.fn();
  const injector = createPageInjector();
  const upload = runInInjectionContext(injector, () =>
    createTerminalPanelUpload({
      activeTab: () => tab,
      client: () => client,
      isCurrent: (candidate) => candidate === tab,
      fileInput: () => null,
      setError,
    }),
  );
  const pasteImages = (...names: string[]) => {
    const files = names.map((name) => new File(["x"], name, { type: "image/png" }));
    const event = Object.assign(new Event("paste", { cancelable: true }), {
      clipboardData: { items: files.map((file) => ({ type: file.type, getAsFile: () => file })) },
    });
    upload.handlePaste(event as unknown as ClipboardEvent);
  };
  return { injector, paste, pasteImages, setError, upload, uploads };
}

const sent = (uploads: readonly unknown[], count: number) =>
  vi.waitFor(() => expect(uploads).toHaveLength(count));

it("pastes the paths once all files have arrived", async () => {
  const { paste, pasteImages, upload, uploads } = setup();
  pasteImages("one.png", "two.png");
  await sent(uploads, 1);
  expect(upload.progress()).toMatchObject({ current: 1, total: 2, state: "uploading" });
  uploads[0]!.reply.resolve({ path: "/tmp/one.png", size: 1 });
  await sent(uploads, 2);
  expect(paste).not.toHaveBeenCalled();
  uploads[1]!.reply.resolve({ path: "/tmp/two.png", size: 1 });
  await vi.waitFor(() => expect(paste).toHaveBeenCalledOnce());
  expect(paste.mock.calls[0]?.[0]).toMatch(/one\.png.* .*two\.png/u);
  expect(upload.progress()).toBeNull();
});

it("stops the upload with the panel, and leaves the shell alone afterwards", async () => {
  const { injector, paste, pasteImages, setError, uploads } = setup();
  pasteImages("one.png", "two.png");
  await sent(uploads, 1);
  setError.mockClear();
  injector.destroy();
  expect(uploads[0]!.signal?.aborted).toBe(true);
  uploads[0]!.reply.resolve({ path: "/tmp/one.png", size: 1 });
  await new Promise((resolve) => setTimeout(resolve));
  expect(uploads).toHaveLength(1);
  expect(paste).not.toHaveBeenCalled();
  expect(setError).not.toHaveBeenCalled();
});

it("offers what arrived after a lost connection, and goes on with the next file", async () => {
  const { paste, pasteImages, upload, uploads } = setup();
  pasteImages("one.png", "two.png");
  await sent(uploads, 1);
  uploads[0]!.reply.resolve({ path: "/tmp/one.png", size: 1 });
  await sent(uploads, 2);
  upload.suspend();
  expect(uploads[1]!.signal?.aborted).toBe(true);
  expect(upload.progress()).toMatchObject({
    state: "failed",
    completed: 1,
    canInsert: true,
    retryable: true,
  });
  upload.retry();
  await sent(uploads, 3);
  uploads[2]!.reply.resolve({ path: "/tmp/two.png", size: 1 });
  await vi.waitFor(() => expect(paste).toHaveBeenCalledOnce());
  expect(paste.mock.calls[0]?.[0]).toMatch(/one\.png.* .*two\.png/u);
});
