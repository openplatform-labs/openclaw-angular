import {
  ChangeDetectionStrategy,
  Component,
  inputBinding,
  signal,
  type Type,
  type WritableSignal,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { ChatToolCard } from "../tool-card";
import type { ToolCardOptions } from "../tool-card-types";
import { settle } from "./settle";

prepareJsdomForCarbon();

type CardState = { readonly card: ToolCard; readonly options: ToolCardOptions };

@Component({
  selector: "app-test-card",
  imports: [ChatToolCard],
  template: `<openclaw-chat-tool-card [card]="state().card" [options]="state().options" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CardHost {
  readonly state = signal<CardState>({
    card: { id: "", name: "" },
    options: { messageKey: "", expanded: false, onToggleExpanded: () => undefined },
  });
}

/** Creates a component in a container that is part of the page until the test ends. */
export function mountIn<T>(
  type: Type<T>,
  inputs: Readonly<Record<string, () => unknown>> = {},
  container: HTMLElement = document.createElement("div"),
): { readonly container: HTMLElement; readonly fixture: ComponentFixture<T> } {
  if (!container.isConnected) {
    document.body.append(container);
  }
  const fixture = TestBed.createComponent(type, {
    bindings: Object.entries(inputs).map(([name, read]) => inputBinding(name, read)),
  });
  const root = fixture.nativeElement as HTMLElement;
  // Without its id the root survives the next createComponent().
  root.removeAttribute("id");
  container.append(root);
  onTestFinished(() => {
    fixture.destroy();
    container.remove();
  });
  return { container, fixture };
}

const cards = new WeakMap<HTMLElement, WritableSignal<CardState>>();

export async function mountCard(
  card: ToolCard,
  options: Partial<ToolCardOptions> = {},
  container: HTMLElement = document.createElement("div"),
): Promise<HTMLElement> {
  // A copy: the original tests change the card between two calls.
  const state: CardState = {
    card: card.live === undefined ? card : { ...card },
    options: { messageKey: "test-message", expanded: true, onToggleExpanded: vi.fn(), ...options },
  };
  const mounted = cards.get(container);
  if (mounted) {
    mounted.set(state);
  } else {
    const { fixture } = mountIn(CardHost, {}, container);
    fixture.componentInstance.state.set(state);
    cards.set(container, fixture.componentInstance.state);
  }
  await settle();
  return container;
}

export function mountTool(
  name: string,
  card: Partial<ToolCard>,
  options?: Partial<ToolCardOptions>,
  container?: HTMLElement,
): Promise<HTMLElement> {
  return mountCard({ id: name, name, ...card }, options, container);
}

export const query = (root: ParentNode | null | undefined, selector: string) =>
  root?.querySelector<HTMLElement>(selector) ?? null;
export const textOf = (root: ParentNode, selector: string) =>
  root.querySelector(selector)?.textContent;
export const cardPart = (root: ParentNode, part: string) => query(root, `.chat-tool-card__${part}`);
