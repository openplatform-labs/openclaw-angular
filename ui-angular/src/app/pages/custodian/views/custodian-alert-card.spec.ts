import { TestBed } from "@angular/core/testing";
import { flushMicrotasks, type RequestFn } from "@ui/app/overlays-access.test-support.ts";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import { updateRunHarness } from "@ui/app/update-run.test-support.ts";
import { i18n } from "@ui/i18n/index.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { renderView } from "../../../chat/questions-approvals/testing/view-page";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { provideUpdateConfirmation } from "../../../shell/updates/update-confirmation";
import { waitForSettled } from "../../agents/state/testing/page-root";
import { CustodianAlertCard } from "./custodian-alert-card";

/** Port of ui/src/pages/custodian/custodian-alert-card.test.ts. */

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));

const update = {
  id: "update-available",
  title: "Update available",
  facts: ["Version 2.0.0 is available."],
  question: "Review the update.",
  action: { label: "Update", target: { kind: "update" as const } },
};

function setup(request = vi.fn<RequestFn>(async () => ({}))) {
  onTestFinished(installDialogPolyfill());
  const harness = updateRunHarness(request);
  const withScopes = (scopes?: string[]) => {
    const { hello } = harness.gateway.snapshot;
    if (hello) {
      harness.update({
        hello: {
          ...hello,
          features: { methods: ["update.run"] },
          ...(scopes ? { auth: { role: "operator", scopes } } : {}),
        },
      });
    }
  };
  withScopes();
  const overlays = createApplicationOverlays(harness.gateway);
  onTestFinished(() => overlays.dispose());
  const context = { gateway: harness.gateway, overlays, navigate: vi.fn() };
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }, provideUpdateConfirmation()],
  });
  return { request, context, withScopes };
}

it.each(["allowed", "revoked"] as const)(
  "checks the permission to update again after the confirmation: %s",
  async (authority) => {
    const { request, withScopes } = setup();
    const postMessage = vi.fn();
    vi.stubGlobal("webkit", { messageHandlers: { openclawUpdate: { postMessage } } });
    onTestFinished(() => void vi.unstubAllGlobals());
    const page = await renderView(CustodianAlertCard, { alert: update });
    expect(page.text(page.get(".custodian__alert-facts"))).toBe("Version 2.0.0 is available.");
    page.get(".custodian__alert-action").click();
    const confirm = await waitForSettled(() => page.button("Update Mac app and restart"));
    if (authority === "revoked") {
      withScopes(["operator.read"]);
    }
    confirm.click();
    await vi.dynamicImportSettled();
    await flushMicrotasks();
    if (authority === "allowed") {
      await waitForSettled(() =>
        expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "start-update" }),
      );
    } else {
      await waitForSettled(() =>
        expect(document.body.textContent).toContain(
          "You need admin access to change update settings or start an update.",
        ),
      );
      expect(postMessage).not.toHaveBeenCalled();
    }
    expect(request.mock.calls.filter(([method]) => method === "update.run")).toEqual([]);
  },
);

it("refuses the update without admin access and says why", async () => {
  const { withScopes, context } = setup();
  withScopes(["operator.read"]);
  const dismissed = vi.fn();
  const page = await renderView(CustodianAlertCard, { alert: update });
  page.view.dismiss.subscribe(dismissed);
  const action = page.get<HTMLButtonElement>(".custodian__alert-action");
  expect(action.disabled).toBe(true);
  expect(action.title).toBe("Admin access required.");
  await page.set({
    alert: { ...update, action: { label: "Open", target: { kind: "navigate", routeId: "logs" } } },
  });
  expect(action.disabled).toBe(false);
  action.click();
  expect(context.navigate).toHaveBeenCalledExactlyOnceWith("logs");
  page.button("Dismiss").click();
  expect(dismissed).toHaveBeenCalledOnce();
});
