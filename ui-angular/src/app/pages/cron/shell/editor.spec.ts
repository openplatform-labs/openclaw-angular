import { TestBed } from "@angular/core/testing";
import { DEFAULT_CRON_FORM } from "@ui/lib/cron/editor-state.ts";
import { jobToForm } from "@ui/lib/cron/form.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { CronProps } from "../cron-props";
import { createCronJob } from "../state/testing/cron-fixture";
import {
  buttonOf,
  get,
  prepareJsdomForCron,
  provideCronView,
  renderCronView,
  renderEditor,
  rowOf,
  testId,
  textOf,
  type,
} from "../testing/cron-view-fixture";

prepareJsdomForCron();

beforeEach(() => {
  provideCronView();
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** Clicks what the floating layer shows after the trigger was pressed. */
async function choose(trigger: HTMLElement, selector: string) {
  trigger.click();
  const choice = await vi.waitFor(() => get(document, selector));
  choice.click();
}

const FREQUENCIES: Record<string, string> = { at: "once", every: "every", cron: "custom" };
const chooseSchedule = (root: ParentNode, kind: string) =>
  choose(
    get(root, testId("cron-schedule-frequency")),
    testId(`cron-schedule-frequency-${FREQUENCIES[kind]}`),
  );

describe("the prompt", () => {
  const payloadText =
    '# Weekly digest\n\n- **Garden**\n\n<script>alert(1)</script>\n<img src=x onerror="alert(1)">\n[unsafe](javascript:alert(1))';

  it("is shown as safe markdown beside the text that can be edited", async () => {
    const { root } = await renderCronView({
      editingJob: createCronJob("markdown-prompt", {
        sessionTarget: "isolated",
        payload: { kind: "agentTurn", message: payloadText },
      }),
      form: { ...DEFAULT_CRON_FORM, payloadKind: "agentTurn", payloadText },
    });
    expect(root.querySelector(".cron-prompt-preview")).toBeNull();
    const details = get<HTMLDetailsElement>(root, ".cron-prompt__preview details");
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    const preview = await vi.waitFor(() => get(root, ".cron-prompt-preview .chat-text"));
    expect(preview.querySelector("h1")?.textContent).toBe("Weekly digest");
    expect(preview.querySelector("li strong")?.textContent).toBe("Garden");
    expect(preview.querySelector('script, [onerror], a[href^="javascript:"]')).toBeNull();
    expect(get<HTMLTextAreaElement>(root, "#cron-payload-text").value).toBe(payloadText);
  });

  it.each([
    { payloadKind: "agentTurn", payloadText: "  " },
    { payloadKind: "systemEvent", payloadText: "# Event" },
    { payloadKind: "script", payloadLocked: true, payloadText: "# Source" },
    { payloadKind: "command", payloadLocked: true, payloadText: "# Source" },
  ] as const)("has no preview for $payloadKind", async (form) => {
    const { root } = await renderEditor(form);
    expect(root.querySelector(".cron-prompt__preview")).toBeNull();
  });

  it("keeps the field and its focus while the form changes", async () => {
    let update: Awaited<ReturnType<typeof renderEditor>>["update"];
    const onFormChange = vi.fn<CronProps["onFormChange"]>((patch) => {
      void update({
        form: { ...DEFAULT_CRON_FORM, ...patch },
        fieldErrors: { payloadText: "cron.errors.agentMessageRequired" },
      });
    });
    const view = await renderEditor({}, { onFormChange });
    update = view.update;
    const field = get<HTMLTextAreaElement>(view.root, "#cron-payload-text");
    field.focus();
    type(field, "Daily check");
    await vi.waitFor(() => expect(textOf(view.root, "#cron-error-payloadText")).toBeTruthy());
    expect(onFormChange).toHaveBeenCalledExactlyOnceWith({ payloadText: "Daily check" });
    expect(view.root.querySelector("#cron-payload-text")).toBe(field);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("Daily check");
  });

  it("has a name of one line", async () => {
    const onFormChange = vi.fn();
    const { root } = await renderCronView({
      editingJob: createCronJob("one"),
      form: { ...DEFAULT_CRON_FORM, name: "Digest" },
      onFormChange,
    });
    const name = get<HTMLTextAreaElement>(root, "#cron-name");
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, bubbles: true });
    name.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    type(name, "Digest\n");
    expect(onFormChange).toHaveBeenCalledExactlyOnceWith({ name: "Digest" });
    expect(name.value).toBe("Digest");
    const created = await renderEditor();
    expect(created.root.querySelector("#cron-name")).toBeNull();
    const copied = await renderEditor({}, { cloning: true });
    expect(copied.root.querySelector("#cron-name")).not.toBeNull();
  });
});

describe("the schedule", () => {
  const frequency = (root: ParentNode) => textOf(root, testId("cron-schedule-frequency"));

  it("shows the fields of its kind and changes it", async () => {
    const onFormChange = vi.fn();
    const every = await renderEditor({ scheduleKind: "every" }, { onFormChange });
    expect(every.root.querySelector("#cron-every-amount")).not.toBeNull();
    expect(every.root.querySelector("#cron-cron-expr")).toBeNull();
    expect(frequency(every.root)).toBe("Every");
    await chooseSchedule(every.root, "cron");
    expect(onFormChange).toHaveBeenCalledWith({ scheduleKind: "cron", deleteAfterRun: false });
    await chooseSchedule(every.root, "at");
    expect(onFormChange).toHaveBeenCalledWith({ scheduleKind: "at", deleteAfterRun: true });

    const once = await renderEditor({ scheduleKind: "at" });
    expect(once.root.querySelector("#cron-schedule-at")).not.toBeNull();

    const custom = await renderEditor(
      { scheduleKind: "cron", cronExpr: "*/15 * * * *", deleteAfterRun: true },
      { onFormChange },
    );
    expect(custom.root.querySelector("#cron-cron-expr")).not.toBeNull();
    expect(rowOf(custom.root, "Delete after it runs")).toBeUndefined();
    await chooseSchedule(custom.root, "every");
    expect(onFormChange).toHaveBeenCalledWith({ scheduleKind: "every", deleteAfterRun: false });
  });

  it("adds up days that are chosen before the form answers, and keeps the last one", async () => {
    const onFormChange = vi.fn();
    const { root } = await renderEditor(
      { scheduleKind: "cron", cronExpr: "0 9 * * 1-5" },
      { onFormChange },
    );
    get(root, testId("cron-schedule-days")).click();
    await vi.waitFor(() => get(document, testId("cron-schedule-day-6")));
    const press = (...days: number[]) => {
      for (const day of days) get(document, testId(`cron-schedule-day-${day}`)).click();
      return onFormChange.mock.lastCall?.[0];
    };
    expect(press(6, 1)).toEqual({ cronExpr: "0 9 * * 2-6" });
    expect(press(2, 3, 4, 5)).toEqual({ cronExpr: "0 9 * * 6" });
    expect(onFormChange).toHaveBeenCalledTimes(6);
    press(6);
    expect(onFormChange).toHaveBeenCalledTimes(6);
  });

  it("keeps deleting after a run when a program's end becomes a date", async () => {
    const onFormChange = vi.fn();
    const { root } = await renderEditor({ scheduleKind: "on-exit" }, { onFormChange });
    expect(frequency(root)).toBe("On exit");
    expect(rowOf(root, "Delete after it runs")).toBeDefined();
    await chooseSchedule(root, "at");
    expect(onFormChange).toHaveBeenCalledWith({ scheduleKind: "at" });
  });

  it("notes only the time zone that it cannot show otherwise", async () => {
    const note = async (form: Parameters<typeof renderEditor>[0]) =>
      textOf((await renderEditor(form)).root, testId("cron-schedule-note"));
    expect(await note({ scheduleKind: "every", everyAmount: "30" })).toBeUndefined();
    expect(await note({ scheduleKind: "cron", cronExpr: "0 9 * * *" })).toBeUndefined();
    expect(
      await note({
        scheduleKind: "cron",
        cronExpr: "0 6,18 * * *",
        cronTz: "America/Los_Angeles",
      }),
    ).toBe("Time zone: America/Los_Angeles");
  });

  it("has suggestions only while the form is open", async () => {
    const { root, update } = await renderEditor(
      {},
      { timezoneSuggestions: ["UTC", "Europe/Vienna"] },
    );
    const zones = get<HTMLDataListElement>(root, "#cron-tz-suggestions");
    const values = () => [...zones.querySelectorAll("option")].map(({ value }) => value);
    const [first] = zones.querySelectorAll("option");
    expect(values()).toEqual(["UTC", "Europe/Vienna"]);
    await update({ timezoneSuggestions: ["UTC", "Europe/Vienna"] });
    expect(zones.querySelector("option")).toBe(first);
    await update({ timezoneSuggestions: ["Europe/Vienna", "Asia/Tokyo"] });
    expect(root.querySelector("#cron-tz-suggestions")).toBe(zones);
    expect(values()).toEqual(["Europe/Vienna", "Asia/Tokyo"]);
    await update({ createOpen: false, mode: "overview" });
    expect(root.querySelector("datalist")).toBeNull();
  });
});

describe("delivery", () => {
  const picker = (root: ParentNode, id: string) => get(root, `openclaw-select-picker:has(#${id})`);

  it("shows the channel and the recipient, or the address", async () => {
    const owner = await renderEditor({ deliveryMode: "announce", deliveryTarget: "owner" });
    expect(textOf(owner.root, "#cron-delivery-mode")).toContain("The owner’s direct messages");
    expect(owner.root.querySelector("#cron-delivery-to")).toBeNull();
    const announce = await renderEditor({ deliveryMode: "announce" }, { channels: ["telegram"] });
    expect(announce.root.querySelector("#cron-delivery-channel")).not.toBeNull();
    expect(announce.root.querySelector("#cron-delivery-to")).not.toBeNull();
    const webhook = await renderEditor(
      { deliveryMode: "webhook" },
      { fieldErrors: { deliveryTo: "cron.errors.webhookUrlRequired" }, canSubmit: false },
    );
    const field = get(webhook.root, "#cron-delivery-to");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe("cron-error-deliveryTo");
    expect(textOf(webhook.root, "#cron-error-deliveryTo")).toBe(
      "Enter the URL where OpenClaw should send results.",
    );
  });

  it("falls back to the configured name of a channel", async () => {
    const { root } = await renderEditor(
      { failureAlertMode: "custom" },
      {
        channels: ["telegram"],
        channelMeta: [{ id: "telegram", label: "", detailLabel: "Telegram" }],
        channelLabels: { telegram: "Telegram fallback" },
      },
    );
    get(picker(root, "cron-failure-alert-channel"), "button").click();
    await vi.waitFor(() =>
      expect(textOf(document, '[role="option"][data-value="telegram"]')).toContain(
        "Telegram fallback",
      ),
    );
  });

  it("offers an agent only where there is a choice", async () => {
    const list = (...ids: string[]) =>
      ({
        defaultId: "main",
        scope: "per-sender",
        mainKey: "main",
        agents: ids.map((id) => ({ id })),
      }) as CronProps["agentsList"];
    const agent = async (agentsList: CronProps["agentsList"], agentId = "") =>
      (await renderEditor({ agentId }, { agentsList })).root.querySelector("openclaw-agent-select");
    expect(await agent(null)).toBeNull();
    expect(await agent(list("main"))).toBeNull();
    expect(await agent(list("main", "writer"))).not.toBeNull();
    const missing = await agent(list("main"), "retired");
    expect(missing?.textContent).toContain("retired");
    expect(missing?.textContent).toContain(t("cron.form.agentNotFound"));
  });
});

describe("checks", () => {
  it("are read aloud and lead to their fields", async () => {
    const { root } = await renderEditor(
      { payloadText: "", everyAmount: "0" },
      {
        fieldErrors: {
          payloadText: "cron.errors.agentMessageRequired",
          everyAmount: "cron.errors.everyAmountInvalid",
        },
        canSubmit: false,
      },
    );
    const messages = [
      "Enter a prompt telling the agent what to do.",
      "Enter a number greater than 0 for the time between runs, such as 30.",
    ];
    expect(
      [...root.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim()),
    ).toEqual(messages);
    const prompt = get(root, "#cron-payload-text");
    expect(prompt.getAttribute("aria-invalid")).toBe("true");
    expect(prompt.getAttribute("aria-describedby")).toContain("cron-error-payloadText");
    const links = [...root.querySelectorAll<HTMLElement>(".cron-form-status__link")];
    expect(links).toHaveLength(2);
    expect(textOf(root, ".cron-submit-reason")).toBe(
      t("cron.form.fixFieldsPlural", { count: "2" }),
    );
    links.find((link) => link.textContent?.includes(messages[0]!))!.click();
    expect(document.activeElement).toBe(prompt);
    links.find((link) => link.textContent?.includes(messages[1]!))!.click();
    expect(document.activeElement?.id).toBe("cron-every-amount");
  });

  it("open the advanced settings that hide an error", async () => {
    const { root, update } = await renderEditor();
    const details = get<HTMLDetailsElement>(root, `${testId("cron-advanced")} details`);
    expect(details.open).toBe(false);
    await update({ fieldErrors: { timeoutSeconds: "cron.errors.timeoutInvalid" } });
    expect(details.open).toBe(true);
    await update({ fieldErrors: {} });
    expect(details.open).toBe(true);
  });

  it("wait for the scheduler before a condition can be set", async () => {
    const { root, update } = await renderEditor({}, { status: null });
    expect(rowOf(root, "Check a condition first")).toBeUndefined();
    expect(root.textContent).not.toContain("turned off for this Gateway (cron.triggers.enabled)");
    await update({ status: { enabled: true, triggersEnabled: true, jobs: 0 } });
    expect(rowOf(root, "Check a condition first")).toBeDefined();
  });

  it("have no section for conditions on a script copy", async () => {
    const { root } = await renderEditor({ payloadKind: "script", payloadLocked: true });
    expect(root.textContent).not.toContain("Conditions");
  });

  it("let a condition be cleared that may not be set any more", async () => {
    const onFormChange = vi.fn();
    const { root } = await renderEditor(
      { triggerEnabled: true, triggerScript: "json({ fire: true })" },
      { status: { enabled: true, triggersEnabled: false, jobs: 0 }, onFormChange },
    );
    buttonOf(root, "Clear check")!.click();
    expect(onFormChange).toHaveBeenCalledExactlyOnceWith({ triggerEnabled: false });
  });

  it("show the condition of a script, which has to go", async () => {
    const onFormChange = vi.fn();
    const script = "const result = await agent('check status')";
    const job = createCronJob("job-script-trigger", {
      payload: { kind: "script", script },
      trigger: { script: "json({ fire: true })" },
    });
    const { root } = await renderCronView({
      jobs: [job],
      editingJob: job,
      onFormChange,
      form: jobToForm(job, DEFAULT_CRON_FORM),
      fieldErrors: { triggerScript: "cron.errors.triggerScriptPayloadUnsupported" },
      canSubmit: false,
    });
    expect(rowOf(root, "Check a condition first")?.querySelector("cds-toggle")).toBeNull();
    expect(root.querySelector("#cron-trigger-script")).toBeNull();
    expect(root.textContent).toContain(
      "Script automations can’t use a separate condition check. Select “Clear check” before saving.",
    );
    const payload = get(root, "pre#cron-payload-text");
    expect(payload.textContent).toBe(script);
    await vi.waitFor(() => expect(textOf(payload, ".hljs-keyword")).toBe("const"));
    expect(textOf(payload, ".hljs-string")).toBe("'check status'");
    expect(root.querySelector("textarea#cron-payload-text")).toBeNull();
    buttonOf(root, "Clear check")!.click();
    expect(onFormChange).toHaveBeenCalledExactlyOnceWith({ triggerEnabled: false });
  });
});

describe("saving", () => {
  const submit = (root: ParentNode) => get<HTMLButtonElement>(root, testId("cron-submit"));

  it("keeps the focus on the button and refuses a second time", async () => {
    const onSubmit = vi.fn();
    const onCancelEdit = vi.fn();
    const { root, update } = await renderCronView({
      editingJob: createCronJob("one"),
      onSubmit,
      onCancelEdit,
    });
    const button = submit(root);
    expect(button.textContent?.trim()).toBe(t("cron.form.saveChanges"));
    button.focus();
    button.click();
    await update({ busy: true });
    expect(button.disabled).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.getAttribute("aria-label")).toBe(t("cron.form.saving"));
    expect(document.activeElement).toBe(button);
    button.click();
    expect(onSubmit).toHaveBeenCalledOnce();
    expect(get<HTMLFieldSetElement>(root, ".cron-editor").disabled).toBe(true);
    get(root, testId("cron-cancel")).click();
    expect(onCancelEdit).not.toHaveBeenCalled();
    await update({ busy: false });
    get(root, testId("cron-cancel")).click();
    expect(onCancelEdit).toHaveBeenCalledOnce();
  });

  it("creates, and closes without saving", async () => {
    const onSubmit = vi.fn();
    const onClosePanel = vi.fn();
    const { root, update } = await renderEditor({}, { onSubmit, onClosePanel });
    expect(submit(root).textContent?.trim()).toBe(t("cron.form.createTask"));
    submit(root).click();
    expect(onSubmit).toHaveBeenCalledOnce();
    get(root, testId("cron-cancel")).click();
    expect(onClosePanel).toHaveBeenCalledOnce();
    await update({ canSubmit: false });
    expect(submit(root).disabled).toBe(true);
  });

  it("is not there for a reader, whose fields are off", async () => {
    const { root } = await renderCronView({ editingJob: createCronJob("one"), canManage: false });
    expect(root.querySelector(testId("cron-submit"))).toBeNull();
    expect(root.querySelector(testId("cron-cancel"))).not.toBeNull();
    for (const field of root.querySelectorAll("fieldset")) expect(field.disabled).toBe(true);
    expect(root.querySelector("app-cron-scratch")).toBeNull();
  });
});

describe("on a phone", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 640px)",
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("the switch is in the form, and the buttons are at its end", async () => {
    const { root } = await renderCronView({ editingJob: createCronJob("one") });
    expect(root.querySelector(`.cron-detail-header ${testId("cron-submit")}`)).toBeNull();
    expect(root.querySelector(`app-cron-editor ${testId("cron-submit")}`)).not.toBeNull();
    expect(root.querySelectorAll(testId("cron-toggle-enabled"))).toHaveLength(1);
    expect(
      root.querySelector(`.cron-editor-active ${testId("cron-toggle-enabled")}`),
    ).not.toBeNull();
  });
});
