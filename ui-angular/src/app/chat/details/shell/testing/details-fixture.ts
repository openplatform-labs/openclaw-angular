import type { EnvironmentProviders, Provider, Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { settle } from "../../../tools/cards/testing/settle";
import { mountView } from "../../../tools/rich-cards/testing/mount-view";
import { ChatDetailsSession } from "../chat-details-session";
import { screen } from "./screen";

/** Test support only. */
export const SESSION_KEY = "agent:main:details";

export const DESKTOP_WORDS = {
  peopleLabel: "People",
  outputsLabel: "Outputs",
  subagentsWorkingLabel: "Working",
};

export function detailsProps(patch: Partial<ChatDetailsProps> = {}): ChatDetailsProps {
  // SAFETY: only members that .tsx files of ui/src declare are missing here; there they are optional.
  return {
    sessionKey: SESSION_KEY,
    currentAgentId: "main",
    messages: [],
    selectedSession: { key: SESSION_KEY, kind: "direct" },
    ...patch,
  } as ChatDetailsProps;
}

/** The application around the details. Call it once, before anything is mounted. */
export function provideDetailsContext(
  fixture: { gateway: ApplicationGateway } = createApplicationGateway(),
  more: Partial<Record<keyof ApplicationContext, unknown>> = {},
  providers: (Provider | EnvironmentProviders)[] = [],
) {
  const describe = vi.fn(async (..._args: unknown[]): Promise<unknown> => undefined);
  const navigate = vi.fn();
  // SAFETY: these are the members that the details read.
  const context = {
    gateway: fixture.gateway,
    basePath: "",
    resourceBasePath: "",
    navigate,
    sessions: { describe },
    ...more,
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_GATEWAY, useValue: fixture.gateway },
      ...providers,
    ],
  });
  return { context, describe, navigate };
}

/** jsdom has no animations. */
export function stubAnimations(): void {
  const native = Object.getOwnPropertyDescriptor(Element.prototype, "animate");
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value: () => ({ cancel() {}, finished: new Promise(() => undefined), addEventListener() {} }),
  });
  onTestFinished(() => {
    if (native) {
      Object.defineProperty(Element.prototype, "animate", native);
    } else {
      Reflect.deleteProperty(Element.prototype, "animate");
    }
  });
}

/** A component of the details whose main input holds its data. */
export function mountDetailsPart<Data extends object>(
  type: Type<unknown>,
  input: string,
  initial: Data,
  inputs: Record<string, unknown> = {},
  options: Parameters<typeof mountView>[2] = {},
) {
  let data = initial;
  const view = mountView(type, { ...inputs, [input]: data }, options);
  return {
    ...view,
    initial,
    screen: screen(view.host),
    get data() {
      return data;
    },
    update(patch: Partial<Data> = {}) {
      data = { ...data, ...patch };
      view.set({ [input]: data });
    },
    query: <T extends HTMLElement>(selector: string) => view.host.querySelector<T>(selector),
    group: (name: string) => view.host.querySelector<HTMLElement>(`[data-details-group="${name}"]`),
  };
}

export async function mountDetailsSession(
  patch: Partial<ChatDetailsProps> = {},
  { desktop = false, presented = true } = {},
) {
  const view = mountDetailsPart(ChatDetailsSession, "props", detailsProps(patch), {
    desktop,
    presented,
  });
  await settle();
  return view;
}
