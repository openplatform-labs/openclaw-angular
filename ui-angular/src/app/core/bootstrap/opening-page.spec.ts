import { loadOpeningPage } from "./opening-page";

const location = (pathname: string, search = "") => ({ pathname, search, hash: "" });

function open(address: ReturnType<typeof location>, startsApplicationRouter = true, basePath = "") {
  const loaded: string[] = [];
  const pages = new Proxy<Record<string, () => Promise<unknown>>>(
    {},
    {
      get: (_, group) => async () => {
        loaded.push(String(group));
        throw new Error("The router reports it.");
      },
    },
  );
  loadOpeningPage({ applicationLocation: address, basePath, startsApplicationRouter }, pages);
  return loaded;
}

it.each([
  ["/new", "new-session"],
  ["/usage", "usage"],
  ["/settings/appearance", "config"],
  ["/chat/main/project-grouping", "chat"],
  ["/dashboard/main/dashboard/proof", "chat"],
])("loads the page of %s", (pathname, group) => {
  expect(open(location(pathname))).toEqual([group]);
});

it("finds the page below a base path", () => {
  expect(open(location("/ui/usage"), true, "/ui")).toEqual(["usage"]);
});

it.each(["/", "/chat", "/chat/main"])("leaves %s to the saved session or the gateway", (path) => {
  expect(open(location(path))).toEqual([]);
});

it("opens the chat of a session that the search names", () => {
  expect(open(location("/chat", "?session=agent%3Amain%3Aproof"))).toEqual(["chat"]);
});

it("loads nothing for an unknown address or a document without the shell", () => {
  expect(open(location("/no/such/page"))).toEqual([]);
  expect(open(location("/usage"), false)).toEqual([]);
});
