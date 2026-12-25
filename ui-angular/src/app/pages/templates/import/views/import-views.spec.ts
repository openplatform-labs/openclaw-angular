import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { ShellLayoutOwner } from "@ui/app/shell-layout-owner.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmDialogOptions } from "../../../../core/dialogs/ui-dialogs";
import { press } from "../../../../shared/dialogs/testing/dialog-dom";
import { flush, installDialogs } from "../../../agents/state/testing/page-root";
import { createTemplatesFixture, requestsOf } from "../../catalog/testing/templates-fixture";
import {
  buttonNamed,
  buttonsNamed,
  installTemplatesDom,
  isDisabled,
  provideTemplatesContext,
} from "../../catalog/testing/templates-view";
import { archivePlan, reviewPlan, weatherSkillReview } from "../testing/plans";
import { TemplateImportReviewView } from "./import-dialog";
import { TemplateUploadView } from "./upload-view";

// The view cases of ui/src/pages/agents-home/template-upload.test.tsx and
// template-import-review.test.tsx. The specs beside the logic hold the others.

let waitFor: ReturnType<typeof installTemplatesDom>["waitFor"];
beforeEach(async () => {
  waitFor = installTemplatesDom().waitFor;
  await i18n.setLocale("en");
});

function mountUpload(
  answers: {
    plan?: () => unknown;
    apply?: () => unknown;
    confirm?: (options: ConfirmDialogOptions) => Promise<boolean>;
  } = {},
  parent: HTMLElement = document.body,
) {
  const confirm = vi.fn(answers.confirm ?? (() => Promise.resolve(true)));
  const fixture = createTemplatesFixture();
  const original = fixture.request.getMockImplementation()!;
  fixture.request.mockImplementation((method, params, options) => {
    if (method === "templates.add.plan") {
      return Promise.resolve().then(answers.plan ?? (() => reviewPlan()));
    }
    return method === "templates.add.apply" && answers.apply
      ? Promise.resolve().then(answers.apply)
      : original(method, params, options);
  });
  provideTemplatesContext(fixture);
  installDialogs({ confirm });
  const view = TestBed.createComponent(TemplateUploadView);
  const root = view.nativeElement as HTMLElement;
  parent.append(root);
  view.autoDetectChanges();
  const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
  const dialog = () => root.querySelector<HTMLElement>("openclaw-modal-dialog");
  return {
    ...fixture,
    confirm,
    view,
    root,
    input,
    dialog,
    choose(name = "example.tgz") {
      Object.defineProperty(input, "files", {
        configurable: true,
        value: [new File(["archive"], name)],
      });
      input.dispatchEvent(new Event("change"));
      flush();
    },
    button: (name: string) => buttonNamed(name, dialog() ?? root),
  };
}

describe("Import of an archive", () => {
  it("reviews, asks once, imports, and stays locked until it knows the result", async () => {
    const planning = createDeferredCore<TemplateAddReviewPlan>();
    const applying = createDeferredCore<unknown>();
    const consent = createDeferredCore<boolean>();
    const { root, input, dialog, choose, button, request, confirm } = mountUpload({
      plan: () => planning.promise,
      apply: () => applying.promise,
      confirm: () => consent.promise,
    });
    const open = vi.spyOn(input, "click").mockImplementation(() => {});
    const [text, icon] = buttonsNamed("Import", root);
    text!.click();
    icon!.click();
    expect(open).toHaveBeenCalledTimes(2);
    expect(input.accept).toContain(".tgz");
    choose();
    await waitFor(() => expect(dialog()?.textContent).toContain("Reviewing template…"));
    expect(dialog()!.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(dialog()!.querySelector('[aria-hidden="true"] .skeleton')).not.toBeNull();
    expect(isDisabled(button("Cancel"))).toBe(false);
    planning.resolve(reviewPlan({ riskAcknowledgementRequired: true, trustWarning: "Warning" }));
    await waitFor(() => expect(buttonsNamed("Import", dialog()!)).toHaveLength(1));
    expect(dialog()!.querySelector("h2")?.textContent).toBe("Example briefing");
    const install = button("Import");
    install.click();
    await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(requestsOf(request, "templates.add.apply")).toHaveLength(0);
    consent.resolve(true);
    await waitFor(() => expect(requestsOf(request, "templates.add.apply")).toHaveLength(1));
    expect(install.getAttribute("aria-label")).toBe("Importing…");
    expect(install.querySelector('[role="status"]')?.textContent).toBe("Importing…");
    expect(install.getAttribute("aria-busy")).toBe("true");
    expect(isDisabled(button("Cancel"))).toBe(true);
    expect(isDisabled(icon!)).toBe(true);
    expect(input.disabled).toBe(true);
    expect(buttonsNamed("Change file", dialog()!)).toHaveLength(0);
    install.click();
    press("Escape", dialog()!.querySelector("dialog")!);
    await waitFor(() => expect(dialog()).not.toBeNull());
    expect(requestsOf(request, "templates.add.apply")).toHaveLength(1);
    applying.reject(new Error("Connection lost after submission"));
    await waitFor(() =>
      expect(dialog()!.querySelector('[role="alert"]')?.textContent).toContain("Connection lost"),
    );
    expect(buttonsNamed("Change file", dialog()!)).toHaveLength(0);
    expect(buttonsNamed("Import", dialog()!)).toHaveLength(0);
  });

  it("closes a pending review with Escape and ignores its late result", async () => {
    const planning = createDeferredCore<TemplateAddReviewPlan>();
    const { dialog, choose, request } = mountUpload({ plan: () => planning.promise });
    choose();
    await waitFor(() => expect(dialog()?.textContent).toContain("Reviewing template…"));
    press("Escape", dialog()!.querySelector("dialog")!);
    await waitFor(() => expect(dialog()).toBeNull());
    planning.resolve(reviewPlan());
    await planning.promise;
    flush();
    expect(dialog()).toBeNull();
    expect(requestsOf(request, "templates.add.apply")).toHaveLength(0);
  });

  it.each([
    { name: "wrong.txt", message: ".tgz", reads: 0 },
    { name: "example.tgz", message: "The required plugin is blocked.", reads: 1 },
  ])("offers another file, but no import, for $name", async ({ name, message, reads }) => {
    const { dialog, choose, button, input, request } = mountUpload({
      plan: () =>
        reviewPlan({ blockers: [{ code: "blocked", path: "plugins.research", message }] }),
    });
    const open = vi.spyOn(input, "click").mockImplementation(() => {});
    choose(name);
    await waitFor(() =>
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(message),
    );
    expect(buttonsNamed("Import", dialog()!)).toHaveLength(0);
    button("Change file").click();
    expect(open).toHaveBeenCalledOnce();
    expect(requestsOf(request, "templates.add.plan")).toHaveLength(reads);
    expect(requestsOf(request, "templates.add.apply")).toHaveLength(0);
  });

  it("moves its button into the header of the phone layout", async () => {
    const main = document.createElement("main");
    main.className = "content";
    document.body.append(main);
    const owner = new ShellLayoutOwner();
    owner.contentRef(main);
    const { root, view, choose, dialog, input } = mountUpload({}, main);
    expect(buttonsNamed("Import", root)).toHaveLength(2);
    const slot = document.body.appendChild(document.createElement("div"));
    owner.registerHeaderActions(slot);
    await waitFor(() => expect(buttonsNamed("Import", slot)).toHaveLength(1));
    const icon = buttonNamed("Import", slot);
    expect(icon.textContent?.trim()).toBe("");
    expect(icon.querySelector("svg")).not.toBeNull();
    const open = vi.spyOn(input, "click").mockImplementation(() => {});
    icon.click();
    expect(open).toHaveBeenCalledOnce();
    choose();
    await waitFor(() =>
      expect(dialog()?.querySelector("h2")?.textContent).toBe("Example briefing"),
    );
    view.destroy();
    expect(slot.childElementCount).toBe(0);
    owner.contentRef(undefined);
  });

  it("shows nothing without the permission to add agents", async () => {
    const { root, publish, context } = mountUpload();
    const { hello } = context.gateway.snapshot;
    publish({ hello: { ...hello!, auth: { ...hello!.auth!, scopes: ["operator.read"] } } });
    await waitFor(() => expect(root.querySelector("button, input")).toBeNull());
  });
});

@Component({
  imports: [TemplateImportReviewView],
  template: `
    <app-template-import-review [plan]="plan()" [readPackagePreview]="read">
      <button data-import-actions type="button">Below</button>
    </app-template-import-review>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ReviewHost {
  readonly plan = signal<TemplateAddReviewPlan>({
    ...archivePlan(),
    reviewFiles: [
      { path: "SOUL.md", content: "Reviewed <b>instructions</b>", workspacePaths: ["SOUL.md"] },
      { path: "scripts/guide.md", content: "Private notes", workspacePaths: ["AGENTS.md"] },
    ],
    skillReviews: [weatherSkillReview],
  });
  readonly read = () => Promise.resolve(null);
}

describe("Review of an archive", () => {
  it("shows the archive in steps, and the warning of a package on its own step only", async () => {
    const fixture = TestBed.createComponent(ReviewHost);
    const root = fixture.nativeElement as HTMLElement;
    document.body.append(root);
    fixture.autoDetectChanges();
    const row = (text: string) =>
      [...root.querySelectorAll<HTMLButtonElement>("button")]
        .find((button) => button.textContent?.includes(text))!
        .click();
    const back = () => root.querySelector<HTMLButtonElement>(".template-steps__back")!.click();
    const heading = (name: string) =>
      waitFor(() => expect(root.querySelector("h2")?.textContent).toBe(name));
    await heading("Example briefing");
    expect(root.querySelector("header")?.textContent).toContain("@example/briefing · v0.1.2");
    expect(root.querySelector("header")?.textContent).toContain("A private briefing");
    expect(root.querySelector(".template-creator__status")).toBeNull();
    expect(root.querySelector(".template-steps__art svg")).not.toBeNull();
    expect(root.querySelector("footer")?.textContent).toContain("Below");
    expect(root.textContent).not.toContain("Skill warning");
    row("Workspace files");
    await waitFor(() => expect(buttonsNamed("AGENTS.md", root)).toHaveLength(1));
    buttonNamed("SOUL.md", root).click();
    await waitFor(() => expect(root.textContent).toContain("Reviewed"));
    back();
    await waitFor(() => expect(buttonsNamed("SOUL.md", root)).toHaveLength(1));
    back();
    await heading("Example briefing");
    row("Skills");
    await waitFor(() => expect(buttonsNamed("@example/weather", root)).toHaveLength(1));
    expect(root.textContent).not.toContain("Skill warning");
    buttonNamed("@example/weather", root).click();
    await waitFor(() => expect(root.textContent).toContain("Skill warning"));
    expect(document.activeElement).toBe(root.querySelector("h2"));
  });
});
