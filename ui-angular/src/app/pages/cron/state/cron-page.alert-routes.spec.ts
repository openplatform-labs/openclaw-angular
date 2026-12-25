import type { CronUpdateParams } from "@openclaw/gateway-protocol/schema/cron.types";
import type { CronJob } from "@ui/api/types.ts";
import {
  callsFor,
  cronRpc,
  listResponse,
  mountCronPage,
  scheduledJob,
  waitFor,
} from "./testing/cron-fixture";

async function openSettings(job: CronJob) {
  const request = cronRpc({
    "cron.list": () => listResponse([job]),
    "cron.get": () => ({ ...job, configRevision: `config-revision-${job.id}` }),
    "cron.update": () => job,
  });
  const mounted = mountCronPage(request);
  await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
  mounted.page.selectJob(mounted.view.jobs[0]!, null, true);
  const { onFormChange: patch, onSubmit } = mounted.page.actions;
  return {
    mounted,
    patch,
    /** Submits and returns the patch as it goes over the wire, where undefined fields disappear. */
    async save() {
      onSubmit();
      await waitFor(() => expect(callsFor(request, "cron.update")).toHaveLength(1));
      const update: CronUpdateParams = JSON.parse(
        JSON.stringify(callsFor(request, "cron.update")[0]?.[1]),
      );
      return update.patch;
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const moved = {
  deliveryChannel: "telegram",
  deliveryTo: "-1002222222222",
  deliveryThreadId: 77,
};

it.each([
  { changes: "topic", alert: { threadId: 41 } },
  { changes: "account", alert: { accountId: "slack-alerts" } },
  { changes: "retyped account", alert: { accountId: "slack-alerts" }, retype: true },
  { changes: "pinned channel", alert: { accountId: "slack-alerts", channel: "slack" } },
  { changes: "both accounts", alert: { accountId: "slack-alerts", threadId: 41 } },
])("saves only the changed alert routing when a report moves ($changes)", async (scenario) => {
  const { alert, retype, changes } = scenario;
  const pinned = changes === "pinned channel";
  const bothAccounts = changes === "both accounts";
  const { mounted, patch, save } = await openSettings(
    scheduledJob("digest", {
      delivery: {
        mode: "announce",
        ...(changes === "topic"
          ? { channel: "telegram", to: "-1001111111111", threadId: 33 }
          : { channel: "slack", to: "channel:C123" }),
        accountId: bothAccounts ? "slack-reports" : undefined,
      },
      failureAlert: { after: 1, ...alert },
    }),
  );
  patch(moved);
  expect(mounted.view.form.failureAlertAccountId).toBe(pinned ? "slack-alerts" : "");
  if (retype) {
    patch({ failureAlertAccountId: "slack-alerts" });
  }
  const saved = await save();
  expect(saved.delivery).toMatchObject({
    channel: "telegram",
    to: "-1002222222222",
    threadId: 77,
  });
  expect(saved.delivery).not.toHaveProperty("failureDestination");
  if (bothAccounts) {
    expect(saved.delivery?.accountId).toBeNull();
  }
  expect(saved.failureAlert).toEqual(
    retype ? { after: 1, accountId: "slack-alerts" } : { after: 1 },
  );
});

it.each([
  { changes: "topic", destination: { threadId: 41 } },
  { changes: "account", destination: { accountId: "slack-alerts" } },
  { changes: "replacement", destination: { accountId: "slack-alerts" }, replaced: true },
])("saves only a changed failure destination when a report moves ($changes)", async (scenario) => {
  const { destination, replaced, changes } = scenario;
  const { patch, save } = await openSettings(
    scheduledJob("digest", {
      delivery: {
        mode: "announce",
        ...(changes === "topic"
          ? { channel: "telegram", to: "-1001111111111", threadId: 33 }
          : { channel: "slack", to: "channel:C123" }),
        failureDestination: destination,
      },
    }),
  );
  patch(moved);
  if (replaced) {
    patch({ deliveryFailureDestination: { ...destination, threadId: 88 } });
  }
  const saved = await save();
  expect(saved.delivery).toMatchObject({ channel: "telegram", to: "-1002222222222", threadId: 77 });
  if (replaced) {
    expect(saved.delivery?.failureDestination).toEqual({ threadId: 88 });
  } else {
    expect(saved.delivery).not.toHaveProperty("failureDestination");
  }
});

it.each(["return", "via last", "replace", "pinned draft"])(
  "keeps account choices across channel edits (%s)",
  async (scenario) => {
    const replace = scenario === "replace";
    const pinnedDraft = scenario === "pinned draft";
    const { mounted, patch, save } = await openSettings(
      scheduledJob("digest", {
        delivery: { mode: "announce", channel: "slack", to: "channel:C123", accountId: "report" },
        failureAlert: { after: 1, accountId: "alerts" },
      }),
    );
    patch({ deliveryChannel: "telegram" });
    expect(mounted.view.form).toMatchObject({ deliveryAccountId: "", failureAlertAccountId: "" });
    if (scenario === "via last") {
      patch({ deliveryChannel: "last" });
    }
    if (pinnedDraft) {
      patch({ failureAlertChannel: "telegram" });
      patch({ failureAlertAccountId: "tg-alerts" });
    }
    const accounts = { deliveryAccountId: "new-report", failureAlertAccountId: "new-alerts" };
    patch({ deliveryChannel: "slack", ...(replace ? accounts : {}) });
    expect(mounted.view.form).toMatchObject(
      replace
        ? accounts
        : {
            deliveryAccountId: "report",
            failureAlertAccountId: pinnedDraft ? "tg-alerts" : "alerts",
          },
    );
    const saved = await save();
    expect(saved.delivery?.accountId).toBe(replace ? "new-report" : "report");
    expect(saved.failureAlert).toEqual({
      after: 1,
      ...(pinnedDraft ? { channel: "telegram", accountId: "tg-alerts" } : {}),
      ...(replace ? { accountId: "new-alerts" } : {}),
    });
  },
);

describe("a recipient that names its provider", () => {
  const to = "telegram:-1002222222222";
  const delivery = {
    mode: "announce",
    channel: "slack",
    to: "channel:C123",
    accountId: "slack-reports",
  } as const;

  it("keeps the account chosen for the report", async () => {
    const { mounted, patch, save } = await openSettings(scheduledJob("digest", { delivery }));
    patch({ deliveryChannel: "telegram", deliveryTo: to });
    patch({ deliveryAccountId: "tg-reports" });
    patch({ deliveryChannel: "last" });
    expect(mounted.view.form.deliveryAccountId).toBe("tg-reports");
    expect((await save()).delivery).toMatchObject({
      channel: "last",
      to,
      accountId: "tg-reports",
    });
  });

  it("keeps the account chosen for the alert", async () => {
    const { patch, save } = await openSettings(
      scheduledJob("digest", {
        delivery,
        failureAlert: { after: 1, to: "slack:C456", accountId: "ops" },
      }),
    );
    patch({ failureAlertTo: to });
    patch({ failureAlertAccountId: "" });
    patch({ failureAlertAccountId: "ops" });
    expect((await save()).failureAlert).toMatchObject({ to, accountId: "ops" });
  });
});
