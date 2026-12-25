import { beforeEach, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { settle } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { provideDetailsContext } from "../shell/testing/details-fixture";
import {
  ChatSubagentMobileHeader,
  type ChatSubagentMobileStop,
} from "./chat-subagent-mobile-header";

/** Port of the header tests in ui/src/pages/chat/chat-dialog-preparation.test.tsx. */
const confirm = vi.fn<DialogService["confirm"]>();

beforeEach(() => {
  confirm.mockReset();
  provideDetailsContext(undefined, {}, [
    { provide: DialogService, useValue: { confirm } },
    provideUiDialogs(),
  ]);
});

function mobileHeader() {
  const onConfirm = vi.fn();
  const back = vi.fn();
  const stop = (target: string, patch: Partial<ChatSubagentMobileStop> = {}) => ({
    target,
    label: "Stop",
    accessibleLabel: "Stop sample worker",
    disabled: false,
    pending: false,
    confirmation: {
      title: "Stop",
      message: "Stop sample worker?",
      confirmLabel: "Stop",
      cancelLabel: "Cancel",
    },
    onConfirm,
    ...patch,
  });
  const view = mountView(
    ChatSubagentMobileHeader,
    {
      sessionKey: "agent:main:subagent:sample",
      title: "Sample worker",
      backLabel: "Back",
      stop: stop("sample-run"),
    },
    { outputs: { back } },
  );
  return {
    ...view,
    stop,
    back,
    onConfirm,
    button: () => view.host.querySelector<HTMLButtonElement>(".chat-subagents-mobile__stop"),
    alert: () => view.host.querySelector('[role="alert"]'),
  };
}

it("shows a mobile confirmation failure, then lets the same Stop control retry", async () => {
  const confirmation = Promise.withResolvers<boolean>();
  confirm.mockReturnValueOnce(confirmation.promise).mockResolvedValueOnce(true);
  const { onConfirm, button, alert } = mobileHeader();
  const first = button()!;
  first.click();
  await settle();
  expect(confirm).toHaveBeenCalledOnce();
  expect(first.disabled).toBe(false);
  confirmation.reject(new Error("Confirmation unavailable"));
  await settle();
  expect(alert()?.textContent).toBe("Confirmation unavailable");
  expect(onConfirm).not.toHaveBeenCalled();
  first.click();
  await settle();
  expect(onConfirm).toHaveBeenCalledOnce();
  expect(alert()).toBeNull();
  expect(button()).toBe(first);
});

it("drops a mobile preparation failure when the retained header changes runs", async () => {
  const confirmation = Promise.withResolvers<boolean>();
  confirm.mockReturnValueOnce(confirmation.promise);
  const { onConfirm, button, alert, set, stop } = mobileHeader();
  const first = button()!;
  first.click();
  set({ stop: stop("replacement-run") });
  confirmation.reject(new Error("Retired confirmation unavailable"));
  await settle();
  expect(alert()).toBeNull();
  expect(button()).toBe(first);
  expect(onConfirm).not.toHaveBeenCalled();
});

it("goes back, and shows no Stop where it is not possible", () => {
  const { back, button, host, set, stop } = mobileHeader();
  host.querySelector<HTMLButtonElement>(".chat-subagents-mobile__back")!.click();
  expect(back).toHaveBeenCalledOnce();
  set({ stop: stop("sample-run", { pending: true }) });
  expect(button()?.disabled).toBe(true);
  expect(button()?.getAttribute("aria-busy")).toBe("true");
  set({ stop: stop("sample-run", { disabled: true }) });
  expect(button()).toBeNull();
  set({ stop: undefined });
  expect(button()).toBeNull();
});
