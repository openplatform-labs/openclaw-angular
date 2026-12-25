import {
  callsFor,
  createCronGateway,
  cronClient,
  cronRpc,
  mountCronPage,
  operatorHello,
  settle,
  waitFor,
} from "./testing/cron-fixture";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("blocks a save until the event catalog and its schema allow it", async () => {
  const catalog = Promise.withResolvers<unknown>();
  const refreshed = Promise.withResolvers<unknown>();
  const read = vi.fn<() => unknown>(() => refreshed.promise).mockReturnValueOnce(catalog.promise);
  const request = cronRpc({
    "mcp.events.list": read,
    "cron.add": () => ({ id: "created-event" }),
  });
  const client = cronClient(request);
  const gateway = createCronGateway(client);
  gateway.publish({
    hello: {
      ...operatorHello(["operator.admin"]),
      features: { methods: ["mcp.events.list", "mcp-events.status"], events: [] },
    },
  });
  const mounted = mountCronPage(client, { gateway });
  const { onFormChange, onOpenCreate, onSubmit } = mounted.page.actions;
  await settle();
  expect(mounted.ensureConfig).not.toHaveBeenCalled();
  onOpenCreate();
  await settle();
  expect(mounted.ensureConfig).toHaveBeenCalled();
  onFormChange({ scheduleKind: "event" });
  onFormChange({
    name: "Deployment alerts",
    payloadText: "Summarize the deployment.",
    eventServer: "deployments",
  });
  onFormChange({ eventName: "deployment.changed" });
  expect(mounted.view).toMatchObject({ canSubmit: false, eventSource: { loading: true } });
  onSubmit();
  await settle();
  expect(callsFor(request, "cron.add")).toHaveLength(0);
  expect(callsFor(request, "mcp.events.list")[0]?.[1]).toEqual({
    agentId: "main",
    serverName: "deployments",
  });

  const answer = {
    serverName: "deployments",
    events: [
      {
        name: "deployment.changed",
        inputSchema: {
          type: "object",
          properties: { project: { type: "string" } },
          required: ["project"],
          additionalProperties: false,
        },
        payloadSchema: true,
      },
    ],
  };
  catalog.resolve(answer);
  await waitFor(() => expect(mounted.view.eventSource.loading).toBe(false));
  expect(mounted.view.fieldErrors.eventArguments).toBeDefined();
  expect(mounted.view.canSubmit).toBe(false);
  onSubmit();
  await settle();
  expect(callsFor(request, "cron.add")).toHaveLength(0);

  onFormChange({ eventArguments: '{"project":"website"}' });
  expect(mounted.view.fieldErrors.eventArguments).toBeUndefined();
  expect(mounted.view.canSubmit).toBe(true);
  mounted.view.eventSource.onRefresh();
  expect(mounted.view.canSubmit).toBe(false);
  onSubmit();
  await settle();
  expect(callsFor(request, "cron.add")).toHaveLength(0);
  refreshed.resolve(answer);
  await waitFor(() => expect(mounted.view.canSubmit).toBe(true));
  onSubmit();
  await waitFor(() => expect(mounted.view.createOpen).toBe(false));
  expect(callsFor(request, "cron.add")).toEqual([
    [
      "cron.add",
      expect.objectContaining({
        schedule: {
          kind: "event",
          source: "mcp-events",
          options: {
            server: "deployments",
            name: "deployment.changed",
            arguments: { project: "website" },
          },
        },
        payload: { kind: "agentTurn", message: "Summarize the deployment." },
      }),
    ],
  ]);
});
