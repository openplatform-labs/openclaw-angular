import { i18n } from "@ui/i18n/index.ts";
import type { AgentIdentityOutcome } from "@ui/pages/agents/identity-actions.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type CarbonButton,
  innerInput,
  type,
} from "../../../features/github-connections/testing/view-queries";
import { overlaySettled } from "../../../shared/floating/testing/popover-dom";
import { DRAWN, drawAvatars } from "../../../shared/identity/testing/avatar-drawing";
import { png, serveAvatarPictures } from "../../../shared/identity/testing/avatar-pictures";
import type { AgentsPageView } from "../state/agents-page-state";
import {
  type Adjust,
  eventually,
  openAgentsPage,
  type OpenPage,
  prepareDom,
  settle,
} from "../testing/open-page";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

const name = (page: OpenPage) => {
  const field = page.field("Display name");
  if (!field) {
    throw new Error("The name cannot be edited here");
  }
  return field;
};
const leave = (field: HTMLElement) =>
  field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));

describe("name and emoji", () => {
  it("are saved for the agent they were written for, also when another one is shown", async () => {
    const saves = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let started = 0;
    const page = await openAgentsPage({
      handlers: { "agents.update": () => saves[started++]!.promise },
    });
    await eventually(() => expect(innerInput(name(page)).value).toBe("Main"));
    type(innerInput(name(page)), "Garden guide");
    leave(name(page));
    await eventually(() =>
      expect(page.gateway.calls("agents.update")).toEqual([
        { agentId: "main", name: "Garden guide" },
      ]),
    );
    expect(name(page).disabled).toBe(false);
    await page.visit("/settings/agents/main/files");
    expect(page.field("Display name")).toBeNull();
    await page.visit("/settings/agents/main");
    expect(innerInput(name(page)).value).toBe("Garden guide");
    await page.visit("/settings/agents/writer");
    await eventually(() => expect(innerInput(name(page)).value).toBe("Writer"));
    expect(name(page).disabled).toBe(false);
    saves[0]!.resolve({ ok: true });
    await settle();
    expect(innerInput(name(page)).value).toBe("Writer");
  });

  it("stay as they were typed while a save fails, and the next edit takes the error away", async () => {
    const outcome = Promise.withResolvers<AgentIdentityOutcome>();
    let state: Partial<ReturnType<AgentsPageView["readData"]>> = {
      identityDraft: { name: "Garden guide", emoji: null, avatar: null },
      identitySaving: true,
      identityOutcome: outcome.promise,
    };
    const adjust: Adjust = (view) => ({
      ...view,
      readData: () => ({ ...view.readData(), ...state }),
      overview: {
        ...view.overview,
        onIdentityFieldChange: (field, value) => {
          const identityDraft = { name: null, emoji: null, avatar: null, [field]: value };
          state = { identityDraft, identityOutcome: null };
          page.adjust((next) => adjust(next));
        },
      },
    });
    const page = await openAgentsPage({ adjust });
    const field = name(page);
    await eventually(() => expect(innerInput(field).value).toBe("Garden guide"));
    expect(field.disabled).toBe(false);
    outcome.resolve({ error: "Synthetic identity save rejected" });
    await eventually(() =>
      expect(page.texts("[role='alert']")).toEqual(["Synthetic identity save rejected"]),
    );
    expect(name(page)).toBe(field);
    expect(innerInput(field).value).toBe("Garden guide");
    type(innerInput(field), "Garden curator");
    await settle();
    expect(page.query("[role='alert']")).toBeNull();
    expect(name(page)).toBe(field);
    expect(field.value).toBe("Garden curator");
  });

  it("keep whole symbols in the emoji", async () => {
    const onIdentityFieldChange = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, overview: { ...view.overview, onIdentityFieldChange } }),
    });
    const field = page.field("Emoji")!;
    await eventually(() => innerInput(field));
    type(innerInput(field), "🦞🦞🦞🦞🦞");
    expect(onIdentityFieldChange).toHaveBeenLastCalledWith("emoji", "🦞🦞🦞🦞");
    expect(field.value).toBe("🦞🦞🦞🦞");
  });

  it("cannot be changed without the right to it", async () => {
    const page = await openAgentsPage({ scopes: ["operator.read"] });
    expect(name(page).disabled).toBe(true);
    expect(page.field("Emoji")!.disabled).toBe(true);
    expect(page.button("Edit avatar").disabled).toBe(true);
  });
});

describe("the picture", () => {
  const picker = (page: OpenPage) => page.query("openclaw-avatar-picker");
  const open = async (page: OpenPage) => {
    page.button("Edit avatar").click();
    await overlaySettled();
    await settle();
    return page.get("openclaw-avatar-picker");
  };
  const identity =
    (revision: number, avatar: string | null = null): Adjust =>
    (view) => ({
      ...view,
      agentIdentityById: {
        main: {
          agentId: "main",
          name: "Main",
          avatar: `/avatar/main?v=${revision}`,
          emoji: "",
        },
      },
      readData: () => {
        const data = view.readData();
        return { ...data, identityDraft: { ...data.identityDraft, avatar } };
      },
    });
  const shown = (page: OpenPage) =>
    page.get(".avatar").querySelector("img")?.getAttribute("src") ?? null;

  it("is read once for the button and the preview", async () => {
    const answer = Promise.withResolvers<void>();
    const { fetchPicture } = serveAvatarPictures(async () => {
      await answer.promise;
      return png();
    });
    const page = await openAgentsPage({ adjust: identity(1) });
    await open(page);
    page.get("[id$='-tab-generate']").click();
    await settle();
    const preview = () => page.get(".avatar-picker__preview").querySelector("img");
    expect(shown(page)).toBeNull();
    expect(preview()?.getAttribute("src") ?? null).toBeNull();
    answer.resolve();
    await eventually(() => expect(shown(page)).toBe("blob:picture-1"));
    expect(preview()?.getAttribute("src")).toBe("blob:picture-1");
    expect(fetchPicture).toHaveBeenCalledOnce();
    expect(fetchPicture.mock.calls[0]?.[0]).toContain("/avatar/main?v=1");
    page.adjust(identity(2));
    await eventually(() => expect(shown(page)).toBe("blob:picture-2"));
    expect(fetchPicture).toHaveBeenCalledTimes(2);
  });

  it("is the chosen one before it is saved", async () => {
    const { fetchPicture } = serveAvatarPictures();
    const page = await openAgentsPage({ adjust: identity(1, "data:image/png;base64,AAAA") });
    expect(shown(page)).toBe("data:image/png;base64,AAAA");
    expect(fetchPicture).not.toHaveBeenCalled();
  });

  it("can be a ready-made character, which closes the picker", async () => {
    drawAvatars();
    const onIdentityAvatarSet = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, overview: { ...view.overview, onIdentityAvatarSet } }),
    });
    const trigger = page.button("Edit avatar");
    trigger.focus();
    const panel = await open(page);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    panel.querySelector<HTMLButtonElement>(".avatar-picker__preset")!.click();
    await eventually(() => expect(onIdentityAvatarSet).toHaveBeenCalledExactlyOnceWith(DRAWN));
    await overlaySettled();
    await settle();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("can be a file", async () => {
    const onIdentityAvatarSelect = vi.fn();
    const page = await openAgentsPage({
      adjust: (view) => ({ ...view, overview: { ...view.overview, onIdentityAvatarSelect } }),
    });
    await open(page);
    page.get("[id$='-tab-upload']").click();
    await settle();
    const input = page.get<HTMLInputElement>("input[type='file']");
    const file = new File(["x"], "me.png", { type: "image/png" });
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onIdentityAvatarSelect).toHaveBeenCalledExactlyOnceWith(file);
    await overlaySettled();
    await settle();
    expect(picker(page)).toBeNull();
  });

  it("can no longer be chosen when the right is lost in between", async () => {
    const page = await openAgentsPage();
    await open(page);
    page.get("[id$='-tab-upload']").click();
    await settle();
    const choose = page.button("Choose image…");
    expect(choose.disabled).toBe(false);
    page.adjust((view) => ({ ...view, access: { ...view.access, canUpdateIdentity: false } }));
    expect(page.button("Choose image…").disabled).toBe(true);
  });

  it("cannot be changed while uploads are off", async () => {
    const page = await openAgentsPage();
    const { config } = page.gateway.context;
    const trigger = (): CarbonButton => page.button("Edit avatar");
    expect(trigger().disabled).toBe(false);
    Object.assign(config.current, { uploadsEnabled: false });
    page.notifyConfig();
    expect(trigger().disabled).toBe(true);
    Object.assign(config.current, { uploadsEnabled: true });
    page.notifyConfig();
    expect(trigger().disabled).toBe(false);
  });

  it("forgets what was started for another agent", async () => {
    const page = await openAgentsPage();
    await open(page);
    page.get("[id$='-tab-generate']").click();
    await settle();
    expect(page.query(".avatar-picker__prompt")).not.toBeNull();
    await page.visit("/settings/agents/writer");
    expect(page.query(".avatar-picker__prompt")).toBeNull();
  });
});
