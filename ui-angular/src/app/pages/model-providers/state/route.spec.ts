import { afterEach, expect, it } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import {
  createPageFixture,
  type Handlers,
  type PageFixture,
} from "../../agents/state/testing/page-fixture";
import { loadModelProvidersRouteData } from "./route";

const authStatus = { ts: 1, providers: [{ provider: "openai", status: "ok", profiles: [] }] };
let fixture: PageFixture;
afterEach(() => fixture.dispose());

async function setup(handlers: Handlers = {}) {
  fixture = await createPageFixture({
    methods: ["models.authStatus", "models.list"],
    handlers: {
      "models.authStatus": () => authStatus,
      "models.list": () => ({ models: [] }),
      ...handlers,
    },
  });
}

function load(search = "", shouldRun = () => true) {
  return loadModelProvidersRouteData(fixture.context, {
    location: { pathname: "/settings/model-providers", search, hash: "" },
    signal: new AbortController().signal,
    shouldRun,
  });
}

it("keeps provider links while connected and disconnected", async () => {
  await setup();
  const search = "?connect=1&provider=%20openai%20";
  expect(await load(search)).toMatchObject({
    connect: true,
    provider: "openai",
    agentId: "main",
    client: fixture.gateway.snapshot.client,
    data: { authStatus },
  });
  fixture.publish({ phase: "reconnecting" });
  expect(await load(search)).toMatchObject({ connect: true, provider: "openai", client: null });
});

it("does not open another agent's key editor from a copied link", async () => {
  await setup();
  const link = "?provider=openai&connect=1&connectProfile=openai%3Adefault&connectAgent=";
  expect(await load(`${link}writer`)).toMatchObject({ agentId: "main", connect: false });
  expect(await load(`${link}main`)).toMatchObject({ connect: true });
});

it("returns the accounts without waiting for the model list", async () => {
  const models = createDeferred<unknown>();
  await setup({ "models.list": () => models.promise });
  const data = await load();
  expect(data.data.authStatus).toEqual(authStatus);
  models.resolve({ models: [] });
  expect(await data.catalog?.promise).toMatchObject({ catalogError: null });
});

it.each<[string, () => void]>([
  ["a lost connection", () => fixture.publish({ phase: "reconnecting" })],
  ["a new client", () => fixture.replaceClient()],
  ["another agent", () => fixture.select("writer")],
])("sends nothing after %s", async (_name, change) => {
  await setup();
  const loading = load();
  change();
  expect(await loading).toMatchObject({ client: null });
  expect(fixture.calls("models.authStatus")).toHaveLength(0);
  expect(fixture.calls("models.list")).toHaveLength(0);
});

it("sends nothing for a superseded visit", async () => {
  await setup();
  expect(await load("", () => false)).toMatchObject({ client: null });
  expect(fixture.calls("models.authStatus")).toHaveLength(0);
});
