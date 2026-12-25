import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import {
  createDraftFixture,
  resetSubmissionMocks,
} from "@ui/pages/new-session/draft-submission-flow.test-support.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createCreationComposerView } from "./creation-composer-view";

afterEach(resetSubmissionMocks);

function setup() {
  const { context } = createDraftFixture();
  const create = (incognito = false) => {
    const composer = new CreationComposer(context, "main", incognito, vi.fn());
    onTestFinished(() => composer.dispose());
    return composer;
  };
  const current = signal<CreationComposer | undefined>(undefined);
  const textareas = new Map<string, HTMLTextAreaElement>();
  const release = vi.fn();
  const injector = createPageInjector();
  const view = runInInjectionContext(injector, () =>
    createCreationComposerView({
      composer: current,
      input: { textarea: (paneId) => textareas.get(paneId) ?? null, release },
      onOpenImage: vi.fn(),
    }),
  );
  const render = () => {
    TestBed.tick();
    const props = view.composer();
    if (props && !textareas.has(props.paneId)) {
      const textarea = document.body.appendChild(document.createElement("textarea"));
      textareas.set(props.paneId, textarea);
    }
    return props;
  };
  return { context, create, current, injector, release, render, textareas, view };
}

const accepted = { key: "agent:main:canonical", initialRun: { status: "idle" as const } };

it("shows nothing without a creation, and follows the text of one", () => {
  const { create, current, render, view } = setup();
  expect(render()).toBeUndefined();
  expect(view.notices()).toEqual([]);
  expect(view.drop()).toBeUndefined();
  const composer = create(true);
  composer.setMessage("first");
  current.set(composer);
  expect(render()).toMatchObject({
    paneId: `creation-${composer.id}`,
    draft: "first",
    incognito: true,
    mentionsUnsupported: true,
    canSend: true,
    connected: false,
  });
  view.composer()!.onDraftChange!("second");
  expect(composer.message).toBe("second");
  expect(view.composer()?.draft).toBe("second");
  expect(view.drop()).toBeDefined();
});

it("queues a follow-up and takes it back", () => {
  const { create, current, render, view } = setup();
  const composer = create();
  current.set(composer);
  render();
  composer.setMessage("follow up");
  void view.composer()!.onSend();
  expect(composer.message).toBe("");
  expect(view.composer()!.queue.map(({ text }) => text)).toEqual(["follow up"]);
  view.composer()!.onQueueRemove(composer.inputs[0]!.id);
  expect(view.composer()!.queue).toEqual([]);
});

it("hands over what was typed last, and forgets the composer", () => {
  const { create, current, release, render, textareas, view } = setup();
  const composer = create();
  current.set(composer);
  const { paneId } = render()!;
  textareas.get(paneId)!.value = "not reported yet";
  composer.focusInput!();
  expect(document.activeElement).toBe(textareas.get(paneId));
  composer.accept(accepted);
  expect(composer.take()?.draft).toBe("not reported yet");
  expect(release).toHaveBeenCalledExactlyOnceWith(paneId);
  // The registry tells the draft, not the creation.
  current.set(undefined);
  TestBed.tick();
  expect(view.composer()).toBeUndefined();
});

it("reads no text area that left the page", () => {
  const { create, current, render, textareas } = setup();
  const composer = create();
  composer.setMessage("kept");
  current.set(composer);
  const textarea = textareas.get(render()!.paneId)!;
  textarea.value = "from a removed field";
  textarea.remove();
  composer.flushInput!();
  expect(composer.message).toBe("kept");
});

it("connects the next creation only, and nothing once it is destroyed", () => {
  const { create, current, injector, render } = setup();
  const first = create();
  const next = create();
  current.set(first);
  const paneId = render()?.paneId;
  current.set(next);
  expect(render()?.paneId).not.toBe(paneId);
  expect([first.flushInput, first.focusInput, first.releasePresentation]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  expect(next.flushInput).toBeTypeOf("function");
  injector.destroy();
  expect(next.flushInput).toBeUndefined();
});

it("says how the start goes on and how to recover", () => {
  const { create, current, render, view } = setup();
  const composer = create();
  current.set(composer);
  render();
  const read = vi.fn();
  const retry = vi.fn();
  composer.setupStatus = { message: "Preparing", check: { label: "Check again", read } };
  composer.recovery = { error: "It stopped", label: "Retry", pending: false, retry };
  composer.notify();
  const [status, failure] = view.notices();
  expect(status).toMatchObject({ tone: "info", message: "Preparing" });
  expect(failure).toMatchObject({ tone: "danger", message: "It stopped" });
  status!.action!.run();
  failure!.action!.run();
  expect([read.mock.calls.length, retry.mock.calls.length]).toEqual([1, 1]);
  composer.recovery = { ...composer.recovery, pending: true };
  composer.setupStatus = undefined;
  composer.error = "Not sent";
  composer.notify();
  expect(view.notices()).toMatchObject([
    { tone: "danger", message: "Not sent", action: { label: "Retry", disabled: true } },
  ]);
});
