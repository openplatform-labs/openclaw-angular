import { BrowserPlatformLocation, PlatformLocation } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { confirmAndStartUpdate, type UpdateProgress } from "@ui/app/update-confirmation.ts";
import { KEYBOARD_SHORTCUTS_REQUEST_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { showToast } from "@ui/lib/toast.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { onTestFinished } from "vitest";
import { App } from "../../app";
import { appConfig } from "../../app.config";
import { showConfirmDialog } from "../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { installGatewaySocket } from "../../core/runtime/testing/gateway-socket";
import { reviewFileDrafts } from "../../pages/chat/live-events/substitutes/file-draft-recovery-dialog";
import { reviewPrivateComposerDraft } from "../../pages/chat/platform/private-composer-recovery-dialog";
import {
  button,
  installDialogDom,
  openModals,
  press,
} from "../../shared/dialogs/testing/dialog-dom";
import { stubLayout } from "../frame/testing/frame-fixture";

/** The application as main.ts starts it, on a scripted gateway. */
async function openApp(url: string) {
  const home = window.location.href;
  window.history.replaceState(null, "", url);
  const dom = installDialogDom();
  installGatewaySocket(
    {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
    },
    { role: "operator", scopes: ["operator.admin"] },
  );
  stubLayout();
  TestBed.configureTestingModule({
    providers: [
      ...appConfig.providers,
      { provide: PlatformLocation, useClass: BrowserPlatformLocation },
    ],
  });
  const fixture = TestBed.createComponent(App);
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  onTestFinished(() => {
    dom.restore();
    window.history.replaceState(null, "", home);
    document.head.querySelectorAll("link").forEach((link) => link.remove());
  });
  fixture.autoDetectChanges();
  const context = TestBed.inject(APPLICATION_CONTEXT);
  await vi.waitFor(() => expect(context.gateway.snapshot.phase).toBe("connected"));
  const modal = (text: string) =>
    vi.waitFor(async () => {
      await dom.completeFrames();
      expect(openModals()).toHaveLength(1);
      expect(openModals()[0]?.textContent).toContain(text);
    });
  const closed = () =>
    vi.waitFor(async () => {
      await dom.completeFrames();
      expect(openModals()).toHaveLength(0);
    });
  return { page, dom, context, modal, closed };
}

it.each([
  ["the shell", "/cron", "openclaw-app-shell app-cron-page"],
  ["a document without a shell", "/approve/abc", "app-approval-page"],
])("asks a question of ui/src on top of %s, and gets the answer", async (_name, url, view) => {
  const { page, modal } = await openApp(url);
  // The first test also loads the code of the page.
  await vi.waitFor(() => expect(page.querySelector(view)).not.toBeNull(), 10_000);
  const answer = showConfirmDialog({
    title: "Delete this session?",
    message: "Its messages are gone then.",
    confirmLabel: "Delete",
  });
  await modal("Delete this session?");
  button("Delete").click();
  await expect(answer).resolves.toBe(true);
});

it("shows the toasts of ui/src in the shell", async () => {
  const { page } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  expect(showToast({ severity: "success", message: "Session archived" })).toBe(true);
  await vi.waitFor(() =>
    expect(page.querySelector(".shell > openclaw-toast-host")?.textContent).toContain(
      "Session archived",
    ),
  );
});

it("opens the list of shortcuts on request, and closes it with Escape", async () => {
  const { page, modal, closed } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  const request = () =>
    window.dispatchEvent(new CustomEvent(KEYBOARD_SHORTCUTS_REQUEST_EVENT, { cancelable: true }));
  request();
  await modal("Keyboard shortcuts");
  press("Escape");
  await closed();
  request();
  await modal("Keyboard shortcuts");
});

it("asks before an update starts", async () => {
  const { page, modal, closed } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  const startGatewayUpdate = vi.fn();
  void confirmAndStartUpdate({
    updateAvailable: { channel: "stable", currentVersion: "1.0.0", latestVersion: "2.0.0" },
    updateSchedule: null,
    viaNativeApp: false,
    isCurrentTarget: () => true,
    startGatewayUpdate,
  });
  await modal("2.0.0");
  press("Escape");
  await closed();
  expect(startGatewayUpdate).not.toHaveBeenCalled();
});

it("says that a running update failed", async () => {
  const { page, modal } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  let tell: (progress: UpdateProgress) => void = () => undefined;
  const progress = (patch: Parameters<typeof createUpdateRunFixture>[0], busy: boolean) =>
    tell({
      run: createUpdateRunFixture(patch),
      busy,
      connected: true,
      restartScheduled: false,
      live: true,
      failure: null,
    });
  void confirmAndStartUpdate({
    updateAvailable: { channel: "stable", currentVersion: "1.0.0", latestVersion: "2.0.0" },
    updateSchedule: null,
    viaNativeApp: false,
    isCurrentTarget: () => true,
    startGatewayUpdate: () => undefined,
    watchUpdateProgress: (listener) => {
      tell = listener;
      return () => undefined;
    },
  });
  await modal("2.0.0");
  button("Update and restart").click();
  await modal("Starting update");
  progress({}, true);
  await modal("in progress");
  progress(
    {
      status: "failed",
      phase: "finished",
      reason: "build-failed",
      finishedAtMs: 3,
      updatedAtMs: 3,
    },
    false,
  );
  // The texts of a failure are registered when the first failure is read.
  await modal("Couldn’t build the update");
});

it("opens the dialog for a new device on every page", async () => {
  const { page, context, modal, closed } = await openApp("/cron");
  await vi.waitFor(() => expect(page.querySelector("app-cron-page")).not.toBeNull());
  void context.overlays.openDevicePairSetup();
  await modal("Connect a mobile app or another device.");
  press("Escape");
  await closed();
  expect(context.overlays.snapshot.devicePairSetupOpen).toBe(false);
});

it("lets a private draft be reviewed", async () => {
  const { modal } = await openApp("/cron");
  const answer = reviewPrivateComposerDraft({
    text: "A private thought",
    attachments: [],
    hasGoal: false,
    pendingReads: 0,
    isCurrent: () => true,
    signal: new AbortController().signal,
  });
  await modal("Keep in this tab");
  press("Escape");
  await expect(answer).resolves.toBe(false);
});

it("lets edited files be reviewed", async () => {
  const { modal, closed } = await openApp("/cron");
  const answer = reviewFileDrafts([
    {
      name: "plan.md",
      path: "notes/plan.md",
      context: undefined,
      content: "An edited plan",
      isCurrent: () => true,
      discard: () => true,
    },
  ]);
  await modal("Copy plan.md");
  button("Keep drafts").click();
  await answer;
  await closed();
});
