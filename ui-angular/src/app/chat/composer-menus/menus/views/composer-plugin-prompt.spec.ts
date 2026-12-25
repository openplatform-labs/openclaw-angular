import { Component, signal, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ComposerPluginPrompt } from "./composer-plugin-prompt";

@Component({
  imports: [ComposerPluginPrompt],
  template: `
    <div class="agent-chat__composer-combobox">
      <textarea #field [value]="text()"></textarea>
      <app-composer-plugin-prompt [text]="text()" [disabled]="disabled()" [input]="field" />
    </div>
  `,
})
class Host {
  readonly text: WritableSignal<string> = signal("");
  readonly disabled = signal(false);
}

// jsdom has none.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

it("puts the name of a plugin over its id, and nothing over any other text", async () => {
  const plugins = [{ id: "github", name: "GitHub", installed: true, hasIcon: false }];
  const request = vi.fn<RequestHandler>(async () => ({ plugins }));
  const { gateway } = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(["plugins.list"], ["operator.read"]),
  });
  Object.assign(gateway, {
    connection: { gatewayUrl: location.origin.replace("http", "ws"), token: "", password: "" },
  });
  // SAFETY: the prompt reads the gateway and the path of the icons.
  const context = { gateway, resourceBasePath: "" } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: APPLICATION_CONTEXT, useValue: context },
    ],
  });
  const fixture = TestBed.createComponent(Host);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  onTestFinished(() => root.remove());
  const settle = async () => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const overlay = () => root.querySelector<HTMLElement>(".agent-chat__plugin-draft-overlay");
  await settle();
  expect(overlay()).toBeNull();

  fixture.componentInstance.text.set("@github open the last issue");
  await settle();
  const shown = overlay()!;
  // Beside the text field, whose styles look for it there.
  expect(shown.previousElementSibling).toBe(root.querySelector("textarea"));
  expect(shown.getAttribute("aria-hidden")).toBe("true");
  expect(shown.querySelector(".plugin-draft-label")?.textContent).toContain("GitHub");
  expect(shown.querySelector(".plugin-draft-reference")?.getAttribute("data-reference")).toBe(
    "@github",
  );
  expect(shown.lastElementChild?.textContent).toBe(" open the last issue");

  fixture.componentInstance.disabled.set(true);
  await settle();
  expect(overlay()).toBeNull();
  expect(root.querySelector<HTMLElement>("app-composer-plugin-prompt")?.style.display).toBe("none");
});
