import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { PluginArtwork } from "./plugin-artwork";
import { createCardsContext } from "./testing/cards-context";

@Component({
  imports: [PluginArtwork],
  template: `<app-plugin-artwork [pluginId]="id()"><i>fallback</i></app-plugin-artwork>`,
})
class Host {
  readonly id = signal("weather");
}

const responses = new Map<string, () => Response | Promise<Response>>();
let created = 0;
const revoked: string[] = [];

async function render() {
  const app = createCardsContext();
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: app.context }],
  });
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    app,
    fixture,
    root,
    host: fixture.componentInstance,
    image: () => root.querySelector("img"),
  };
}

beforeEach(() => {
  created = 0;
  revoked.length = 0;
  responses.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      const found = [...responses].find(([id]) => url.includes(id));
      return found ? found[1]() : new Response(null, { status: 404 });
    }),
  );
  URL.createObjectURL = () => `blob:picture-${(created += 1)}`;
  URL.revokeObjectURL = (url) => void revoked.push(url);
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

// The browser draws an SVG on a canvas first, which jsdom cannot do.
const picture = () => new Response("png", { headers: { "content-type": "image/png" } });

it("shows its content until the picture is there", async () => {
  let answer = (_response: Response): void => undefined;
  responses.set("weather", () => new Promise((resolve) => (answer = resolve)));
  const { root, image } = await render();
  expect(root.textContent).toBe("fallback");
  answer(picture());
  await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe("blob:picture-1"));
  expect(image()!.getAttribute("alt")).toBe("");
  expect(root.textContent).toBe("");
});

it("keeps its content when there is no picture or it is broken", async () => {
  const { root, host, fixture, image } = await render();
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(image()).toBeNull();
  responses.set("calendar", picture);
  host.id.set("calendar");
  await vi.waitFor(() => expect(image()).not.toBeNull());
  image()!.dispatchEvent(new Event("error"));
  await fixture.whenStable();
  expect(root.textContent).toBe("fallback");
});

it("loads again for another connection, and releases what it does not need", async () => {
  responses.set("weather", picture);
  const { app, fixture, image } = await render();
  await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe("blob:picture-1"));
  app.emit({}, 1);
  await vi.waitFor(() => expect(image()?.getAttribute("src")).toBe("blob:picture-2"));
  expect(revoked).toContain("blob:picture-1");
  fixture.destroy();
  expect(revoked).toContain("blob:picture-2");
});
