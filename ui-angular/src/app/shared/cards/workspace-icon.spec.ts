import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { WorkspaceIcon } from "./workspace-icon";

type Source = ReturnType<WorkspaceIcon["source"]>;
const source = (name: string, more: Partial<NonNullable<Source>> = {}): NonNullable<Source> => ({
  routeUrl: `/workspace-icon/${name}`,
  authTokens: [],
  authReady: true,
  ...more,
});

@Component({
  imports: [WorkspaceIcon],
  template: `
    <openclaw-workspace-icon class="plain" [source]="source()" />
    <openclaw-workspace-icon class="own" [source]="null"><i>own</i></openclaw-workspace-icon>
  `,
})
class Host {
  readonly source = signal<Source>(null);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    root,
    fixture,
    host: fixture.componentInstance,
    image: () => root.querySelector<HTMLImageElement>(".plain img"),
    folder: () => root.querySelector(".plain svg"),
  };
}

beforeEach(() => {
  let created = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.includes("missing")
        ? new Response(null, { status: 404 })
        : new Response("picture", { headers: { "content-type": "image/png" } });
    }),
  );
  URL.createObjectURL = () => `blob:icon-${(created += 1)}`;
  URL.revokeObjectURL = () => undefined;
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

it("shows a folder, or its content, without an icon", async () => {
  const { root, folder, image } = await render();
  expect(folder()).not.toBeNull();
  expect(image()).toBeNull();
  expect(root.querySelector(".own")!.textContent).toBe("own");
  expect(root.querySelector(".own svg")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("loads the icon once the sign-in is known, and drops one that is broken", async () => {
  const { host, fixture, folder, image } = await render();
  host.source.set(source("project", { authReady: false }));
  await fixture.whenStable();
  expect(fetch).not.toHaveBeenCalled();
  host.source.set(source("project"));
  await vi.waitFor(() => expect(image()?.getAttribute("src")).toMatch(/^blob:/u));
  expect(folder()).toBeNull();
  image()!.dispatchEvent(new Event("error"));
  await fixture.whenStable();
  expect(folder()).not.toBeNull();
  host.source.set(source("other"));
  await vi.waitFor(() => expect(image()).not.toBeNull());
});

it("keeps the folder when the gateway has no icon", async () => {
  const { host, fixture, folder, image } = await render();
  host.source.set(source("missing"));
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  await fixture.whenStable();
  expect(image()).toBeNull();
  expect(folder()).not.toBeNull();
});
