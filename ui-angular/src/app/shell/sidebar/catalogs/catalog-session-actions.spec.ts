import { TestBed } from "@angular/core/testing";
import type { SessionsCatalogImportResult } from "@openclaw/gateway-protocol";
import { buildCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import type { ConfirmDialogRef } from "../../../core/dialogs/dialog-ref";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { ToastHostElement } from "../../../core/toasts/toast-host.element";
import { catalogSessionActions, runCatalogSessionAction } from "./catalog-session-actions";
import { catalogHost, menuRequest } from "./testing/catalog-fixture";

const ids = (...args: Parameters<typeof catalogSessionActions>) =>
  catalogSessionActions(...args).map(({ id, disabledReason }) => (disabledReason ? `!${id}` : id));

it("offers what the session, the role and the terminal allow", () => {
  const { host } = catalogHost();
  expect(ids(host, menuRequest)).toEqual(["viewer", "import", "terminal", "delete"]);
  expect(catalogSessionActions(host, menuRequest).at(-1)?.danger).toBe(true);
  host.terminalAvailable = false;
  expect(ids(host, { ...menuRequest, canDelete: false })).toEqual([
    "viewer",
    "import",
    "!terminal",
  ]);
  const reader = catalogHost([], ["operator.read"]);
  expect(ids(reader.host, menuRequest)).not.toContain("import");
  const native = { ...menuRequest, key: { ...menuRequest.key, catalogId: "openclaw" } };
  expect(ids(host, native)).toContain("!original");
  expect(ids(host, { ...native, originalUrl: "https://example.test/chat" })).toContain("original");
});

it("opens the viewer and the terminal", async () => {
  const { host } = catalogHost();
  await runCatalogSessionAction(host, "viewer", menuRequest);
  expect(host.prepareSessionNavigation).toHaveBeenCalledWith(
    buildCatalogSessionKey(menuRequest.key, "main"),
    "/chat/main/catalog",
    undefined,
  );
  expect(host.onNavigate).toHaveBeenLastCalledWith("chat", menuRequest.navigation);
  await runCatalogSessionAction(host, "terminal", menuRequest);
  expect(host.onNavigate).toHaveBeenLastCalledWith("terminal", expect.anything());
  host.onNavigate.mockClear();
  host.terminalAvailable = false;
  await runCatalogSessionAction(host, "terminal", menuRequest);
  expect(host.onNavigate).not.toHaveBeenCalled();
});

function dialogs() {
  TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
  const service = TestBed.inject(DialogService);
  // jsdom has no popover API.
  const popover = { showPopover: vi.fn(), hidePopover: vi.fn() };
  Object.assign(HTMLElement.prototype, popover);
  const toasts = document.body.appendChild(new ToastHostElement());
  onTestFinished(() => {
    toasts.remove();
    TestBed.resetTestingModule();
    for (const name of Object.keys(popover)) {
      Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  });
  return {
    shown: () => toasts.toasts.map(({ options }) => options),
    async confirm(): Promise<ConfirmDialogRef> {
      let dialog: ConfirmDialogRef | undefined;
      await vi.waitFor(() => {
        dialog = service.dialogs().find((ref): ref is ConfirmDialogRef => ref.kind === "confirm");
        expect(dialog).toBeDefined();
      });
      if (!dialog) {
        throw new Error("No confirmation is open.");
      }
      return dialog;
    },
  };
}

it("asks before it deletes, and leaves the page of the deleted session", async () => {
  const { host } = catalogHost();
  const { confirm } = dialogs();
  const cancelled = runCatalogSessionAction(host, "delete", menuRequest);
  (await confirm()).cancel();
  await cancelled;
  expect(host.sessionData.archiveSessionCatalog).not.toHaveBeenCalled();

  const { sourceHomeId: _home, ...key } = menuRequest.key;
  host.getRouteSessionKey.mockReturnValue(buildCatalogSessionKey(key, "main"));
  const deleted = runCatalogSessionAction(host, "delete", { ...menuRequest, key });
  (await confirm()).confirm();
  await deleted;
  expect(host.sessionData.archiveSessionCatalog).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ catalogGeneration: 1 }),
    { ...key, agentId: "main", confirmNoOtherRunner: true },
  );
  expect(host.onNavigate).toHaveBeenCalledExactlyOnceWith("chat", {
    pathname: "/chat",
    search: "",
    hash: "",
  });
});

it("deletes nothing when the list changed during the question", async () => {
  const { host } = catalogHost();
  const { confirm } = dialogs();
  const running = runCatalogSessionAction(host, "delete", menuRequest);
  const dialog = await confirm();
  host.sessionData.sessionScopeGeneration += 1;
  dialog.confirm();
  await running;
  expect(host.sessionData.archiveSessionCatalog).not.toHaveBeenCalled();
});

const result: SessionsCatalogImportResult = {
  sessionKey: "agent:main:imported",
  importedItems: 2,
  totalItems: 2,
  complete: true,
  created: true,
};

it("imports with the trimmed name and offers the new session", async () => {
  const { host } = catalogHost();
  const { shown } = dialogs();
  host.sessionData.importSessionCatalog.mockResolvedValue(result);
  await runCatalogSessionAction(host, "import", menuRequest);
  expect(host.sessionData.importSessionCatalog).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ catalogGeneration: 1 }),
    { ...menuRequest.key, agentId: "main", displayName: "Keep these notes" },
  );
  await vi.waitFor(() =>
    expect(shown()).toEqual([
      expect.objectContaining({ severity: "success", message: "Imported 2 chat items." }),
    ]),
  );
  shown()[0]?.onAction?.();
  expect(host.onNavigate).toHaveBeenCalledExactlyOnceWith("chat", {
    pathname: "/chat/main/imported",
    search: "",
    hash: "",
  });
});

it.each(["success", "failure"])(
  "reports no %s of an import that another connection retired",
  async (outcome) => {
    const { host, mutation } = catalogHost();
    const { shown } = dialogs();
    const reply = Promise.withResolvers<SessionsCatalogImportResult>();
    host.sessionData.importSessionCatalog.mockReturnValue(reply.promise);
    const running = runCatalogSessionAction(host, "import", menuRequest);
    mutation.current = false;
    if (outcome === "success") {
      reply.resolve(result);
    } else {
      reply.reject(new Error("Source device is unavailable"));
    }
    await running;
    await vi.dynamicImportSettled();
    expect(shown()).toEqual([]);
  },
);

it("refuses an import after the role lost the access", async () => {
  const { host } = catalogHost([], ["operator.read"]);
  await runCatalogSessionAction(host, "import", menuRequest);
  expect(host.sessionData.importSessionCatalog).not.toHaveBeenCalled();
});
