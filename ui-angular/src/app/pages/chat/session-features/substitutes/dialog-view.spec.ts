import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { createDialogView } from "./dialog-view";

@Component({ template: "" })
class Content {}

it("opens again after its state could not be made", async () => {
  const view = createDialogView<object>();
  TestBed.configureTestingModule({ providers: [view.provide(Content)] });
  await TestBed.runInInjectionContext(async () => {
    const dialogs = inject(DialogService);
    const failing = view.open({
      label: "Move",
      cancelValue: null,
      createState: () => {
        throw new Error("no state");
      },
    });
    await expect(failing).rejects.toThrow("no state");
    const close = vi.fn();
    const answer = view.open<string | null>({
      label: "Move",
      cancelValue: null,
      createState: (finish) => ({ finish, close }),
    });
    const second = view.open({ label: "Move", cancelValue: "busy", createState: () => ({}) });
    await expect(second).resolves.toBe("busy");
    dialogs.active()?.cancel();
    await expect(answer).resolves.toBeNull();
    expect(close).toHaveBeenCalledOnce();
  });
});
