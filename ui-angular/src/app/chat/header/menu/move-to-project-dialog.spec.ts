import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  gatewayClient,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import {
  provideMoveToProjectDialog,
  showMoveToProjectDialog,
} from "../../../pages/chat/session-features/substitutes/move-to-project-dialog";
import { installDialogDom, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { renderDialogPage } from "../../../shared/dialogs/testing/dialog-page";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { ContinueInTerminalDialog } from "./continue-in-terminal-dialog";
import { MoveToProjectDialog } from "./move-to-project-dialog";
import { mountPart } from "./testing/mount";

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => {
  dom = installDialogDom();
  prepareJsdomForPopovers();
});
afterEach(() => dom.restore());

const projects = [
  { id: "project-1", name: "Website", checkouts: [] },
  {
    id: "project-2",
    name: "Billing",
    checkouts: [{ path: "billing", commit: "eac9b90e94b1", unsavedFiles: 2 }],
  },
];

async function open(answers: Record<string, () => unknown>) {
  TestBed.configureTestingModule({
    providers: [provideMoveToProjectDialog(MoveToProjectDialog)],
  });
  const page = await renderDialogPage(dom);
  const request = vi.fn<RequestHandler>(async (method) => answers[method]?.());
  const moved = showMoveToProjectDialog({
    client: gatewayClient(request),
    key: "agent:main:current",
  });
  await vi.waitFor(async () => {
    await page.settle();
    expect(document.querySelector("app-move-to-project-dialog")).not.toBeNull();
  });
  const dialog = document.querySelector<HTMLElement>("app-move-to-project-dialog")!;
  return { dialog, moved, request, settle: page.settle };
}

it("moves the files to the project that was chosen, and stays open after a failure", async () => {
  let fail = true;
  const { dialog, moved, request, settle } = await open({
    "projects.moveSessionOptions": () => ({ available: true, projects }),
    "projects.moveSession": () => {
      if (fail) {
        throw new Error("folder in use");
      }
      return { status: "moved" };
    },
  });
  const trigger = dialog.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!;
  expect(trigger.textContent).toContain("Website");
  trigger.click();
  await settle();
  const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
  expect(options.map((option) => option.textContent?.trim())).toEqual(["Website", "Billing"]);
  options[1]?.click();
  await settle();
  expect(dialog.textContent).toContain("Changes to 2 files will be copied.");
  expect(dialog.textContent).not.toContain("eac9b90e94b1");
  dialog.querySelector("form")?.requestSubmit();
  await vi.waitFor(async () => {
    await settle();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("folder in use");
  });
  fail = false;
  dialog.querySelector("form")?.requestSubmit();
  await expect(moved).resolves.toBe(true);
  expect(request).toHaveBeenLastCalledWith("projects.moveSession", {
    sessionKey: "agent:main:current",
    projectId: "project-2",
    checkout: "billing",
  });
});

it("says why there is nothing to choose", async () => {
  const { dialog, moved } = await open({
    "projects.moveSessionOptions": () => {
      throw new Error("offline");
    },
  });
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain("offline");
  expect(dialog.querySelector('[aria-haspopup="listbox"]')).toBeNull();
  dialog.querySelector<HTMLElement>("cds-button")?.click();
  await expect(moved).resolves.toBe(false);
});

it.each(["button", "cancel"] as const)("closes the terminal command by %s", async (action) => {
  const view = await mountPart(ContinueInTerminalDialog, {
    command: "openclaw resume --handoff fixture",
  });
  await dom.completeFrames();
  const dismiss = vi.fn();
  view.fixture.componentRef.setInput("command", "openclaw resume --handoff current");
  const instance = view.fixture.componentInstance;
  if (!(instance instanceof ContinueInTerminalDialog)) {
    throw new Error("Another component");
  }
  instance.dismiss.subscribe(dismiss);
  await view.settle();
  expect(view.text("code")).toBe("openclaw resume --handoff current");
  expect(openModals()).toHaveLength(1);
  if (action === "button") {
    view.need("openclaw-modal-actions cds-button").click();
  } else {
    view.need("openclaw-modal-dialog").dispatchEvent(new CustomEvent("modal-cancel"));
  }
  expect(dismiss).toHaveBeenCalledOnce();
});
