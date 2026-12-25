import { type ComponentRef, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import { i18n } from "@ui/i18n/index.ts";
import { templateCreatorFlow } from "@ui/pages/templates/creator-flow.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buttonNamed,
  buttonsNamed,
  installTemplatesDom,
  provideTemplatesContext,
} from "../../catalog/testing/templates-view";
import {
  createCreatorFixture,
  pendingPublication,
  pluginSummary,
  reviewed,
  skillContent,
  target,
  type CreatorFixture,
} from "../testing/creator-fixture";
import { TemplateCreatorInlineReview, TemplateCreatorReviewPlacement } from "./creator-placements";

// The view cases of ui/src/pages/templates/creator-review.test.tsx. The specs beside the logic hold
// the others.

let waitFor: ReturnType<typeof installTemplatesDom>["waitFor"];
beforeEach(async () => {
  waitFor = installTemplatesDom().waitFor;
  await i18n.setLocale("en");
});

function draw<T>(component: Type<T>, inputs: Record<string, unknown>) {
  const fixture = TestBed.createComponent(component);
  const ref: ComponentRef<T> = fixture.componentRef;
  for (const [name, value] of Object.entries(inputs)) {
    ref.setInput(name, value);
  }
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.autoDetectChanges();
  return { ref, root, destroy: () => fixture.destroy() };
}

/** Opens the draft beside its chat. */
function drawSidebar(fixture: CreatorFixture, inputs: Record<string, unknown> = {}) {
  provideTemplatesContext(fixture);
  const flow = templateCreatorFlow(fixture.context);
  flow.open(target.agentId, target.draftId, target.sessionKey);
  return { flow, ...draw(TemplateCreatorReviewPlacement, inputs) };
}

const drawInline = (payload: unknown = target) =>
  draw(TemplateCreatorInlineReview, {
    payload,
    sessionKey: target.sessionKey,
    agentId: target.agentId,
  });

const card = (root: ParentNode) =>
  root.querySelector<HTMLElement>('[aria-label="Publish Template"]');
const status = (root: ParentNode) => root.querySelector("header [role=status]")?.textContent;
const dialog = (root: ParentNode) => root.querySelector<HTMLElement>("openclaw-modal-dialog");
const row = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find((button) =>
    button.textContent?.includes(text),
  )!;

describe("Publish card", () => {
  it("publishes once, on request only, and keeps its card for the receipt", async () => {
    const fixture = createCreatorFixture();
    const { root } = drawSidebar(fixture);
    await waitFor(() => expect(buttonsNamed("Publish", root)).toHaveLength(1));
    const shown = card(root)!;
    expect(status(root)).toBe("Unpublished");
    expect(shown.querySelector("h2")?.textContent).toBe(reviewed.displayName);
    expect(shown.textContent).toContain("by @maker");
    expect(shown.textContent).toContain(reviewed.description);
    expect(shown.textContent).not.toContain("Workspace files");
    const pending = createDeferredCore<unknown>();
    fixture.setAnswer((method) =>
      method === "templates.drafts.publish" ? pending.promise : undefined,
    );
    const publish = buttonNamed("Publish", root);
    publish.click();
    publish.click();
    await waitFor(() => expect(buttonsNamed("Publishing", root)).toHaveLength(1));
    const busy = buttonNamed("Publishing", root);
    expect(busy.getAttribute("aria-busy")).toBe("true");
    busy.click();
    expect(buttonsNamed("Preview", root)).toHaveLength(0);
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(1);
    pending.resolve(pendingPublication);
    await waitFor(() => expect(status(root)).toBe("Pending"));
    expect(card(root)).toBe(shown);
    const link = shown.querySelector("a")!;
    expect(link.textContent?.trim()).toBe("View submission");
    expect(link.getAttribute("href")).toBe(`${pendingPublication.url}?view=submission`);
    expect(link.rel).toBe("noopener noreferrer");
    expect(shown.textContent).not.toMatch(/email/iu);
  });

  it.each(["none", "unconfirmed"])(
    "offers after a failure with effect %s only what is safe",
    async (effect) => {
      const fixture = createCreatorFixture({
        answer: (method) => {
          if (method === "templates.drafts.publish") {
            throw gatewayRequestError("UNAVAILABLE", "Not accepted", {
              details: { templatePublication: { effect } },
            });
          }
          return undefined;
        },
      });
      const { root } = drawSidebar(fixture);
      await waitFor(() => expect(buttonsNamed("Publish", root)).toHaveLength(1));
      buttonNamed("Publish", root).click();
      await waitFor(() =>
        expect(status(root)).toBe(effect === "none" ? "Not published" : "Unconfirmed"),
      );
      expect(buttonsNamed("Publish", root)).toHaveLength(0);
      expect(buttonsNamed("Retry", root)).toHaveLength(effect === "none" ? 1 : 0);
      expect(buttonsNamed("Check status", root)).toHaveLength(effect === "none" ? 0 : 1);
    },
  );

  it("offers a retry without a card when the first review fails", async () => {
    let reads = 0;
    const fixture = createCreatorFixture({
      answer: (method) => {
        if (method === "templates.drafts.review" && reads++ === 0) {
          throw new Error("Draft review failed");
        }
        return undefined;
      },
    });
    provideTemplatesContext(fixture);
    const { root } = drawInline();
    await waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain("Draft review failed"),
    );
    expect(card(root)).toBeNull();
    buttonNamed("Try again", root).click();
    await waitFor(() => expect(buttonsNamed("Publish", root)).toHaveLength(1));
    expect(root.querySelectorAll('[aria-label="Publish Template"]')).toHaveLength(1);
  });

  it("shows the packaged avatar, and says so where a file has no preview", async () => {
    const iconUrl = "data:image/png;base64,iVBORw0KGgo=";
    const fixture = createCreatorFixture({
      review: {
        ...reviewed,
        iconUrl,
        files: [
          ...reviewed.files,
          { path: "assets/icon.png", workspacePaths: ["avatars/avatar.png"] },
        ],
      },
    });
    const { root } = drawSidebar(fixture);
    await waitFor(() =>
      expect(card(root)?.querySelector("header img")?.getAttribute("src")).toBe(iconUrl),
    );
    buttonNamed("Preview", root).click();
    await waitFor(() =>
      expect(dialog(root)?.querySelector("header img")?.getAttribute("src")).toBe(iconUrl),
    );
    row(dialog(root)!, "Workspace files").click();
    await waitFor(() => expect(row(dialog(root)!, "View all")).toBeDefined());
    row(dialog(root)!, "View all").click();
    await waitFor(() => expect(buttonsNamed("assets/icon.png", dialog(root)!)).toHaveLength(1));
    buttonNamed("assets/icon.png", dialog(root)!).click();
    await waitFor(() =>
      expect(dialog(root)!.textContent).toContain("This preview isn’t available."),
    );
  });
});

describe("Preview of a draft", () => {
  it.each([
    ["Skills", "Release notes", skillContent, "skills.detail"],
    ["Plugins", "GitHub", pluginSummary, "plugins.catalog.get"],
  ])("reads a pinned package of %s when it is opened", async (kind, name, content, method) => {
    const fixture = createCreatorFixture();
    const { root } = drawSidebar(fixture);
    await waitFor(() => expect(buttonsNamed("Preview", root)).toHaveLength(1));
    buttonNamed("Preview", root).click();
    await waitFor(() => expect(dialog(root)?.querySelector("h2")).toBeTruthy());
    expect(dialog(root)!.querySelector("h2")?.textContent).toBe(reviewed.displayName);
    row(dialog(root)!, kind).click();
    await waitFor(() => expect(buttonsNamed(name, dialog(root)!)).toHaveLength(1));
    expect(fixture.calls(method)).toHaveLength(0);
    buttonNamed(name, dialog(root)!).click();
    await waitFor(() => expect(dialog(root)!.textContent).toContain(content));
    expect(fixture.calls(method)).toHaveLength(1);
    buttonNamed("Close", dialog(root)!).click();
    await waitFor(() => expect(dialog(root)).toBeNull());
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(0);
  });

  it("closes when the draft changes, and its old Publish does nothing", async () => {
    const fixture = createCreatorFixture();
    const { root } = drawSidebar(fixture);
    await waitFor(() => expect(buttonsNamed("Preview", root)).toHaveLength(1));
    buttonNamed("Preview", root).click();
    await waitFor(() => expect(dialog(root)).not.toBeNull());
    const old = buttonNamed("Publish", dialog(root)!);
    fixture.setAnswer((method) =>
      method === "templates.drafts.read"
        ? { revision: "c".repeat(64), content: JSON.stringify({ scope: {} }) }
        : undefined,
    );
    await vi.advanceTimersByTimeAsync(2500);
    await waitFor(() => expect(dialog(root)).toBeNull());
    expect(buttonNamed("Preparing…", root).getAttribute("aria-busy")).toBe("true");
    expect(buttonsNamed("Publish", root)).toHaveLength(0);
    old.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.calls("templates.drafts.publish")).toHaveLength(0);
  });
});

describe("ClawHub sign-in card", () => {
  const verificationUrl = "https://clawhub.example/cli/device";
  const userCode = "ZYXW-2345";

  it.each(["copied", "denied"])("hands the code over: %s", async (outcome) => {
    const started = createDeferredCore<unknown>();
    const fixture = createCreatorFixture({
      signIn: true,
      answer: (method, { action }) => {
        if (method !== "templates.drafts.signIn") {
          return undefined;
        }
        return action === "status"
          ? { status: "required" }
          : action === "start"
            ? started.promise
            : { status: "cancelled" };
      },
    });
    provideTemplatesContext(fixture);
    const written = createDeferredCore<undefined>();
    const writeText = vi.fn(() => written.promise);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const replace = vi.fn();
    // SAFETY: the two members that the sign-in uses.
    const tab = { location: { replace }, close: vi.fn() } as unknown as Window;
    const open = vi.spyOn(window, "open").mockReturnValue(tab);
    const { root } = drawInline();
    await waitFor(() =>
      expect(root.querySelector('[role="status"]')?.textContent).toBe("Sign in to ClawHub"),
    );
    const button = root.querySelector<HTMLButtonElement>("button")!;
    const name = () =>
      [...button.querySelectorAll('span:not([aria-hidden="true"])')].at(-1)?.textContent;
    expect(name()).toBe("Sign in");
    button.click();
    button.click();
    await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    started.resolve({
      status: "pending",
      requestId: "one",
      verificationUrl,
      userCode,
      pollAfterMs: 60_000,
      expiresAt: Date.now() + 600_000,
    });
    await waitFor(() =>
      expect(root.querySelector("[data-approval-code]")?.textContent).toBe(userCode),
    );
    expect(root.querySelector("button")).toBe(button);
    expect(name()).toBe("Copy & open ClawHub");
    expect(open).not.toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
    button.click();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(userCode);
    expect(open).toHaveBeenCalledOnce();
    if (outcome === "copied") {
      written.resolve(undefined);
      await waitFor(() => expect(replace).toHaveBeenCalledWith(verificationUrl));
      expect(root.querySelector('[role="alert"]')).toBeNull();
      return;
    }
    written.reject(new Error("Permission denied"));
    await waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain("Copy the code manually"),
    );
    const link = root.querySelector("a")!;
    expect(link.textContent?.trim()).toBe("Open ClawHub");
    expect(link.getAttribute("href")).toBe(verificationUrl);
    expect(link.rel).toBe("noopener noreferrer");
    expect(replace).not.toHaveBeenCalled();
    buttonNamed("Cancel", root).click();
    await waitFor(() => expect(root.querySelector("[data-approval-code]")).toBeNull());
    expect(root.querySelector('[role="status"]')?.textContent).toContain("Sign-in cancelled");
    expect(root.textContent).not.toContain(userCode);
  });
});

describe("Place of a draft in the chat", () => {
  it("moves from below the chat into the transcript and follows the session", async () => {
    const fixture = createCreatorFixture();
    const { root, ref, flow } = drawSidebar(fixture, { sessionKey: target.sessionKey });
    await waitFor(() => expect(buttonsNamed("Publish", root)).toHaveLength(1));
    const inline = drawInline();
    await waitFor(() => expect(buttonsNamed("Publish", inline.root)).toHaveLength(1));
    expect(card(root)).toBeNull();
    inline.destroy();
    flow.open(target.agentId, target.draftId, target.sessionKey);
    await waitFor(() => expect(card(root)).not.toBeNull());
    ref.setInput("sessionKey", "agent:research:other");
    await waitFor(() => expect(root.textContent?.trim()).toBe(""));
  });

  it.each([null, "text", { agentId: "research" }, { ...target, sessionKey: "agent:other:main" }])(
    "reads nothing for the tool result %j",
    async (payload) => {
      const fixture = createCreatorFixture();
      provideTemplatesContext(fixture);
      const { root } = drawInline(payload);
      await waitFor(() => expect(root.querySelector("app-inline-alert")).not.toBeNull());
      expect(fixture.calls("templates.drafts.review")).toHaveLength(0);
      expect(fixture.calls("templates.drafts.read")).toHaveLength(0);
    },
  );
});
