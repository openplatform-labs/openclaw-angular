import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { AgentSelectOptions } from "@ui/pages/new-session/target-controls.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { installResizeObserverStub } from "@ui/test-helpers/resize-observer.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import {
  prepareJsdomForComposer,
  provideComposerApplication,
} from "../../../chat/composer/shell/testing/composer-page";
import { DraftAgentArc } from "./agent-arc";

prepareJsdomForComposer();
beforeEach(() => {
  installResizeObserverStub();
  vi.stubGlobal("matchMedia", (media: string) =>
    createMediaQueryList(media, media.includes("reduced-motion")),
  );
});
afterEach(() => vi.unstubAllGlobals());

function mount(names: readonly string[]) {
  provideComposerApplication();
  const onSelect = vi.fn();
  const params = signal<AgentSelectOptions>({
    agentId: names[0]!,
    agents: names.map((id) => ({ id, name: id.toUpperCase() })),
    agentIdentity: undefined,
    disabled: false,
    identityTargetsRef: () => undefined,
    onIdentityTargetsChange: () => undefined,
    onSelect,
  } as unknown as AgentSelectOptions);
  const fixture = TestBed.createComponent(DraftAgentArc);
  const root = fixture.nativeElement as HTMLElement;
  const show = () => {
    fixture.componentRef.setInput("params", params());
    TestBed.tick();
  };
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  show();
  return {
    onSelect,
    faces: () => [...root.querySelectorAll<HTMLButtonElement>(".agent-arc__face")],
    change: (next: Partial<AgentSelectOptions>) => {
      params.update((current) => ({ ...current, ...next }));
      show();
    },
  };
}

it("names the agent in the middle and the ones to switch to", () => {
  const { faces } = mount(["ada", "bob", "cy"]);
  const [ada, bob] = faces();
  expect(ada?.getAttribute("aria-haspopup")).toBe("listbox");
  expect(ada?.getAttribute("aria-label")).toContain("ADA");
  expect(bob?.hasAttribute("aria-haspopup")).toBe(false);
  expect(bob?.getAttribute("aria-label")).toContain("BOB");
  expect(ada?.dataset["off"]).toBe("0");
});

it("chooses a neighbour, and moves when another one is chosen elsewhere", () => {
  const { faces, onSelect, change } = mount(["ada", "bob", "cy"]);
  const [ada, bob, cy] = faces();
  bob?.click();
  expect(onSelect).toHaveBeenCalledExactlyOnceWith("bob");
  change({ agentId: "cy" });
  expect(cy?.dataset["off"]).toBe("0");
  expect(cy?.getAttribute("aria-haspopup")).toBe("listbox");
  expect(ada?.hasAttribute("aria-haspopup")).toBe(false);
  expect(faces()[0]).toBe(ada);
});

it("chooses nothing while the session is created", () => {
  const { faces, onSelect, change } = mount(["ada", "bob"]);
  change({ disabled: true });
  faces()[1]?.click();
  expect(onSelect).not.toHaveBeenCalled();
});
