import { TestBed } from "@angular/core/testing";
import type { UserProfile } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n, t } from "@ui/i18n/index.ts";
import { uploadsDisabledMessage } from "@ui/lib/uploads.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { innerInput, type } from "../../features/github-connections/testing/view-queries";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { profileHello } from "./state/testing/profile-fixture";
import { ada, adaUser, openProfile, type OpenOptions } from "./testing/open-profile";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const scopes = (...list: string[]): Partial<ApplicationGatewaySnapshot> => ({
  hello: profileHello(list),
});
const nobody = { selfUser: null } satisfies Partial<ApplicationGatewaySnapshot>;

/** The browser's part of the work on a picture. Three bytes come out of it. */
function stubPictures(decode: () => Promise<void>) {
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = () => "blob:avatar";
      static override revokeObjectURL = () => {};
    },
  );
  vi.stubGlobal(
    "Image",
    class {
      decoding = "auto";
      src = "";
      naturalWidth = 512;
      naturalHeight = 256;
      decode = decode;
    },
  );
  const { prototype } = HTMLCanvasElement;
  vi.spyOn(prototype, "getContext").mockReturnValue({
    drawImage: () => {},
  } as unknown as ReturnType<typeof prototype.getContext>);
  vi.spyOn(prototype, "toBlob").mockImplementation((callback, type) =>
    callback(new Blob([new Uint8Array([1, 2, 3])], { type: type ?? "image/png" })),
  );
}

beforeEach(() => i18n.setLocale("en"));
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await i18n.setLocale("en");
});

function open(options: OpenOptions = {}) {
  const page = openProfile(options);
  const name = () =>
    page.get<HTMLElementTagNameMap["cds-text-input"]>(".identity-name-control cds-text-input");
  return {
    ...page,
    name,
    typeName(value: string) {
      type(innerInput(name()), value);
      TestBed.tick();
    },
    picker: () => page.query<HTMLInputElement>('input[type="file"]'),
    chooseFile() {
      const file = new File(["avatar"], "avatar.webp", { type: "image/webp" });
      const picker = page.get<HTMLInputElement>('input[type="file"]');
      Object.defineProperty(picker, "files", { configurable: true, value: [file] });
      picker.dispatchEvent(new Event("change", { bubbles: true }));
      TestBed.tick();
    },
    refresh: () => page.get<HTMLButtonElement>(".profile-refresh button"),
    access: () => page.get("#settings-profile-access"),
  };
}

async function opened(options: OpenOptions = {}) {
  const page = open(options);
  await page.ready();
  return page;
}

describe("the page", () => {
  it("follows the locale while it is open", async () => {
    const page = open({ snapshot: nobody });
    const title = () => page.get("#settings-profile-identity h2").textContent.trim();
    const english = title();
    await i18n.setLocale("de");
    await page.settled(() => {
      expect(title()).toBe(t("profilePage.identity.title"));
      expect(title()).not.toBe(english);
    });
  });

  it("shows the identity before the usage statistics and opens them", async () => {
    const page = await opened();
    await page.settled(() =>
      expect(page.query('[data-github-connection="personal"]')).not.toBeNull(),
    );
    const identity = page.get("#settings-profile-identity");
    expect(page.text(identity)).toContain("Unavailable");
    expect(page.text(identity)).not.toContain("No single verified GitHub sign-in account");
    expect(
      page.texts(".settings-row__title").filter((row) => row === "Linked emails"),
    ).toHaveLength(1);
    expect(page.get("app-settings-page-header cds-link, app-settings-page-header a")).toMatchObject(
      {
        href: "https://docs.openclaw.ai/concepts/user-model",
      },
    );
    const usage = page.get<HTMLAnchorElement>("a.settings-row--nav");
    expect(usage.getAttribute("href")).toBe("/usage");
    expect(page.text(usage)).toContain("Usage statistics");
    expect(identity.compareDocumentPosition(usage)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    // A new tab or window is the browser's work.
    const leave = (event: Event) => event.preventDefault();
    document.addEventListener("click", leave);
    for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
      usage.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
    }
    document.removeEventListener("click", leave);
    expect(page.navigate).not.toHaveBeenCalled();
    page.press(usage);
    expect(page.navigate).toHaveBeenCalledWith("usage");
  });

  it("says how to get a profile on a connection without one, and asks for nothing", async () => {
    const page = open({
      snapshot: nobody,
      agents: [{ id: "main", identity: { name: "Molty", emoji: "🦞" } }],
    });
    await page.settled(() =>
      expect(page.text(page.get("#settings-profile-identity"))).toContain(
        "This connection has no personal profile",
      ),
    );
    expect(page.text(page.get("#settings-profile-identity"))).toContain(
      "Cloudflare Access, Tailscale Serve, or a trusted proxy",
    );
    expect(page.text(page.get(".profile-hero__name"))).toBe("Molty");
    expect(new Set(page.request.mock.calls.map(([method]) => method))).toEqual(
      new Set(["users.self"]),
    );
    expect(page.query(".identity-name-control")).toBeNull();
    expect(page.picker()).toBeNull();
    expect(page.query('.profile-auth-add-account, input[type="password"]')).toBeNull();
    expect(page.query("#settings-profile-attribution")).toBeNull();
    page.press(page.button("Connection settings"));
    expect(page.navigate).toHaveBeenCalledWith("connection");
  });

  it("shows one line while it connects, and offline", () => {
    const away = { hello: null, selfUser: undefined, client: null };
    const page = open({ snapshot: { ...away, phase: "connecting" } });
    expect(page.texts(".settings-empty")).toEqual([t("profilePage.access.connecting")]);
    expect(page.query(".profile-refresh")).toBeNull();
    page.publish({ phase: "offline" as ApplicationGatewaySnapshot["phase"] });
    expect(page.texts(".settings-empty")).toEqual([t("profilePage.offline")]);
  });

  it("reports itself as ready and reloads through the outlet", async () => {
    const page = await opened();
    expect(page.route().status()).toEqual({ kind: "ready" });
    page.route().reload!();
    await page.settled(() => expect(page.calls("users.self")).toHaveLength(2));
  });

  it("scrolls to the section of the address once the page shows it", async () => {
    const reading = Promise.withResolvers<unknown>();
    const scrolled = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    const page = open({
      hash: "#settings-profile-attribution",
      handlers: { "users.self": () => reading.promise },
    });
    expect(scrolled).not.toHaveBeenCalled();
    reading.resolve({ profile: ada });
    await page.settled(() => expect(scrolled).toHaveBeenCalledOnce());
    expect(scrolled.mock.contexts).toEqual([page.get("#settings-profile-attribution")]);
    expect(scrolled).toHaveBeenCalledWith({ block: "start" });

    page.go("#settings-profile-personal-instructions");
    await page.ready();
    expect(scrolled).toHaveBeenCalledOnce();
    page.publish({
      hello: profileHello(["operator.write"], {
        policy: { hasMultipleSessionSharingIdentities: true },
      }),
    });
    await page.settled(() => expect(scrolled).toHaveBeenCalledTimes(2));
    expect(scrolled.mock.contexts[1]).toBe(page.get("#settings-profile-personal-instructions"));
  });
});

describe("the identity", () => {
  it("reads it once at a time, says what failed, and reads again", async () => {
    const first = Promise.withResolvers<never>();
    const answers: unknown[] = [first.promise];
    const page = open({
      handlers: { "users.self": () => answers.shift() ?? { profile: ada } },
    });
    await page.settled(() => expect(page.calls("users.self")).toHaveLength(1));
    const refresh = page.refresh();
    expect(refresh.getAttribute("aria-busy")).toBe("true");
    expect(refresh.getAttribute("aria-label")).toBe(t("common.refreshing"));
    expect(page.query("#settings-profile-identity app-settings-skeleton")).not.toBeNull();
    page.press(refresh);
    page.press(refresh);
    expect(page.calls("users.self")).toHaveLength(1);

    first.reject(new Error("identity unavailable: OPENAI_API_KEY=sk-1234567890abcdef"));
    await page.settled(() => expect(refresh.getAttribute("aria-busy")).toBeNull());
    expect(refresh.getAttribute("aria-label")).toBe(t("common.refresh"));
    expect(page.text(page.get("app-inline-alert"))).toContain(
      "identity unavailable: OPENAI_API_KEY=sk-123...cdef",
    );
    expect(page.text()).not.toContain("sk-1234567890abcdef");
    page.press(page.button("Retry"));
    await page.settled(() => expect(page.name().value).toBe("Ada"));
    expect(page.query("app-inline-alert")).toBeNull();
  });

  it("saves the name with the button and with Enter, and locks the picture meanwhile", async () => {
    let profile: UserProfile = { ...ada };
    const saved = Promise.withResolvers<void>();
    const page = await opened({
      handlers: {
        "users.self": () => ({ profile }),
        "users.setDisplayName": async ({ displayName }) => {
          profile = { ...profile, displayName: String(displayName) };
          await saved.promise;
          return { profile };
        },
      },
    });
    const save = page.get<HTMLButtonElement>('.identity-name-control button[type="submit"]');
    expect(save.disabled).toBe(true);
    page.typeName("Augusta Ada");
    expect(save.disabled).toBe(false);
    page.press(save);
    await page.settled(() => expect(save.getAttribute("aria-busy")).toBe("true"));
    // It keeps the focus, so it is not disabled while it saves.
    expect(save.disabled).toBe(false);
    expect(save.getAttribute("aria-label")).toBe(t("common.saving"));
    expect(page.name().readonly).toBe(true);
    expect(page.picker()?.disabled).toBe(true);
    expect(page.button("Choose image").disabled).toBe(true);
    page.press(save);
    saved.resolve();
    await page.settled(() => expect(save.getAttribute("aria-busy")).toBeNull());
    expect(page.calls("users.setDisplayName")).toEqual([
      { profileId: ada.id, displayName: "Augusta Ada" },
    ]);
    await page.ready();
    expect(page.text(page.get(".profile-hero__name"))).toBe("Augusta Ada");

    page.typeName("Ada L.");
    const enter = { key: "Enter", bubbles: true, composed: true, cancelable: true };
    innerInput(page.name()).dispatchEvent(
      new KeyboardEvent("keydown", { ...enter, isComposing: true }),
    );
    expect(page.calls("users.setDisplayName")).toHaveLength(1);
    innerInput(page.name()).dispatchEvent(new KeyboardEvent("keydown", enter));
    await page.settled(() => expect(page.calls("users.setDisplayName")).toHaveLength(2));
  });

  it("shows the new picture while it is sent and keeps an unsaved name", async () => {
    const avatarBefore = "/api/users/profile-1/avatar?v=before";
    const decoded = Promise.withResolvers<void>();
    stubPictures(() => decoded.promise);
    const sent = Promise.withResolvers<unknown>();
    const page = await opened({
      snapshot: { selfUser: { ...adaUser, avatarUrl: avatarBefore } },
      handlers: { "users.setAvatar": () => sent.promise },
    });
    page.typeName("Unsaved draft");
    const click = vi.spyOn(page.picker()!, "click").mockImplementation(() => {});
    page.press(page.button("Choose image"));
    expect(click).toHaveBeenCalledOnce();
    page.chooseFile();
    expect(page.picker()).toMatchObject({
      accept: "image/png,image/jpeg,image/webp",
      value: "",
      disabled: true,
    });
    expect(page.button("Processing…").getAttribute("aria-busy")).toBe("true");
    expect(page.name().disabled).toBe(true);
    const preview = () =>
      page.query<HTMLImageElement>('.identity-avatar-control img[src^="data:"]');
    expect(preview()).toBeNull();
    decoded.resolve();
    await page.settled(() => expect(preview()?.src).toBe("data:image/webp;base64,AQID"));
    page.press(page.refresh());
    expect(page.calls("users.self")).toHaveLength(1);
    sent.resolve({
      profile: { ...ada, hasAvatar: true, avatarMime: "image/png", updatedAt: 3 },
      avatarRevision: "current",
    });
    await page.ready();
    expect(preview()).toBeNull();
    expect(page.gateway.snapshot.selfUser?.avatarUrl).toContain("?v=current");
    expect(page.name().value).toBe("Unsaved draft");
  });

  it("takes the upload away when the gateway forbids it, also for a picture in work", async () => {
    const decoded = Promise.withResolvers<void>();
    stubPictures(() => decoded.promise);
    const page = await opened();
    page.chooseFile();
    page.config.publish({ uploadsEnabled: false });
    expect(page.picker()).toBeNull();
    expect(page.findButton("Choose image")).toBeNull();
    decoded.resolve();
    await page.settled(() =>
      expect(page.text(page.get(".identity-error"))).toContain(uploadsDisabledMessage()),
    );
    expect(page.calls("users.setAvatar")).toEqual([]);
    expect(page.name().disabled).toBe(false);
    expect(page.query(".identity-avatar-control openclaw-viewer-avatar")).not.toBeNull();
  });

  it("lets a person with the right to read change their own profile", async () => {
    const page = await opened({ snapshot: scopes("operator.read") });
    expect(page.findButton("Choose image")).not.toBeNull();
  });

  it("does not ask for the profile without the right to read it", async () => {
    const page = open({ snapshot: scopes("operator.approvals") });
    await page.settled(() =>
      expect(page.text(page.get("#settings-profile-identity"))).toContain(
        t("profilePage.identity.profileUnavailable"),
      ),
    );
    expect(page.calls("users.self")).toEqual([]);
    expect(page.query(".identity-name-control")).toBeNull();
  });

  it("leaves out what only a person has for the owner of the gateway", async () => {
    const owner = { ...ada, id: "gateway-owner", emails: [], ssoEmail: "owner@example.test" };
    const page = open({
      snapshot: { selfUser: { id: owner.id, name: "Owner" } },
      handlers: { "users.self": () => ({ profile: owner }) },
    });
    await page.settled(() => expect(page.row("SSO email")).toBeDefined());
    const rows = page.texts("#settings-profile-identity .settings-row__title");
    expect(rows).not.toContain("Linked emails");
    expect(rows).not.toContain("Discord account");
    expect(rows).not.toContain("Channel accounts");
    expect(page.text(page.row("SSO email"))).toContain("owner@example.test");
  });

  it("links to a verified GitHub account", async () => {
    const githubIdentity = { login: "ada", profileUrl: "https://github.com/ada" };
    const page = await opened({
      handlers: { "users.self": () => ({ profile: { ...ada, githubIdentity } }) },
    });
    const link = page.get<HTMLAnchorElement>(".identity-github-login");
    expect(link).toMatchObject({ href: "https://github.com/ada", target: "_blank" });
    expect(link.rel).toContain("noopener");
    expect(link.textContent.trim()).toBe("@ada");
  });
});

describe("the attribution", () => {
  const github = { name: "verified-ada", email: "101+verified-ada@users.noreply.github.com" };
  const credited = { ...ada, gitCoauthorAvailable: true, gitCoauthorIdentity: github };
  const setting = (page: ReturnType<typeof open>, id: string) => {
    const row = page.get(`[id="${id}"]`);
    return { row, toggle: row.querySelector("cds-toggle")! };
  };

  it("switches at once and goes back with the reason when the gateway refuses", async () => {
    const answer = Promise.withResolvers<unknown>();
    const page = await opened({
      handlers: {
        "users.self": () => ({ profile: credited }),
        "users.prefs.set": () => answer.promise,
      },
    });
    const credit = setting(page, "profile.gitCoauthor");
    const link = setting(page, "profile.prAttribution");
    expect(credit.toggle).toMatchObject({ toggled: true, disabled: false });
    expect(link.toggle).toMatchObject({ toggled: false, disabled: false });
    // Anywhere in the row, except on its link.
    page.press(credit.row);
    await page.settled(() => expect(credit.toggle.toggled).toBe(false));
    expect(page.calls("users.prefs.set")).toEqual([
      expect.objectContaining({ entries: { "git.coauthor.enabled": false } }),
    ]);
    // One change at a time. The switch in work keeps the focus.
    expect(credit.toggle.disabled).toBe(false);
    expect(link.toggle.disabled).toBe(true);
    page.press(credit.row);
    page.press(link.row);
    expect(page.calls("users.prefs.set")).toHaveLength(1);
    answer.reject(new Error("The preferences are read-only."));
    await page.settled(() => expect(credit.toggle.toggled).toBe(true));
    expect(page.text(page.get("#settings-profile-attribution .identity-error"))).toContain(
      "The preferences are read-only.",
    );
    expect(page.query("#settings-profile-identity .identity-error")).toBeNull();
  });

  it("names the public address of the credit, not the one for sign-in", async () => {
    const page = await opened({ handlers: { "users.self": () => ({ profile: credited }) } });
    const { row } = setting(page, "profile.gitCoauthor");
    expect(page.texts("#settings-profile-attribution code")).toEqual([
      `${github.name} <${github.email}>`,
    ]);
    expect(page.text(row)).toContain("public noreply address");
    expect(page.text(row)).not.toContain("ada@example.test");
  });

  it("does not offer a credit without an address to credit", async () => {
    const page = await opened({
      handlers: { "users.self": () => ({ profile: { ...ada, gitCoauthorAvailable: false } }) },
    });
    const { row, toggle } = setting(page, "profile.gitCoauthor");
    expect(toggle).toMatchObject({ toggled: false, disabled: true });
    expect(page.text(row)).toContain("Ask your administrator to supply co-author details");
    page.press(row);
    expect(page.calls("users.prefs.set")).toEqual([]);
  });
});

describe("the access", () => {
  it.each([
    [["operator.read"], "You can view settings and activity."],
    [["operator.write"], "You have permission to send messages and make changes."],
    [["operator.sessions.read"], "You have permission to view your own sessions."],
    [["operator.admin"], "You have admin access."],
    [["operator.approvals"], "Your access is limited."],
    [
      ["operator.read", "operator.sessions.write"],
      "You have permission to work in your own sessions.",
    ],
  ])("explains %j and keeps the names of the scopes closed", (list, summary) => {
    const page = open({ snapshot: { ...nobody, ...scopes(...list) } });
    const access = page.access();
    expect(page.texts("#settings-profile-access .settings-row__title")[0]).toBe(summary);
    const details = access.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(page.text(details.querySelector("summary"))).toBe("Show details");
    expect(page.text(details.querySelector(".scopes"))).toBe(list.join(", "));
    expect(page.text(access)).toContain(
      "Sessions, browsers, and tools may have additional restrictions.",
    );
    expect(page.text(access)).toContain("Ask your admin to review your access.");
    expect(page.calls("users.prefs.get")).toEqual([]);
  });

  it("tells unreported permissions from none", () => {
    const page = open({ snapshot: { ...nobody, hello: null } });
    expect(page.text(page.access())).toContain(
      "Couldn’t confirm your access. Reconnect to try again.",
    );
    page.publish(scopes());
    expect(page.text(page.access())).toContain("This connection has no permissions.");
    expect(page.text(page.access())).not.toContain("Couldn’t confirm");
  });

  it("reconnects and keeps the last answer and the editor meanwhile", () => {
    const page = open({ snapshot: { ...nobody, ...scopes("operator.admin") } });
    page.connect.mockImplementation(() => page.publish({ phase: "reconnecting" }));
    const editor = page.get("openclaw-personal-instructions");
    page.press(page.button("Reconnect"));
    expect(page.connect).toHaveBeenCalledExactlyOnceWith();
    expect(page.text(page.access())).toContain("You have admin access.");
    expect(page.get("openclaw-personal-instructions")).toBe(editor);
    page.publish({ ...scopes("operator.read"), phase: "connected" });
    expect(page.text(page.get(".scopes"))).toBe("operator.read");
  });

  it("offers to ask for more access where the shell allows it", () => {
    const page = open({
      snapshot: { ...nobody, ...scopes("operator.read") },
      upgrade: { phase: "available" },
    });
    expect(page.scopeUpgrade.activate).toHaveBeenCalledOnce();
    page.press(page.button("Request admin"));
    expect(page.scopeUpgrade.request).toHaveBeenCalledOnce();
    page.upgrade({ phase: "pending", requestId: "r1" });
    expect(page.text(page.row(t("profilePage.access.adminRequest")))).toContain("r1");
    page.press(page.button("Retry"));
    page.press(page.button("Cancel"));
    expect(page.scopeUpgrade.retry).toHaveBeenCalledOnce();
    expect(page.scopeUpgrade.cancel).toHaveBeenCalledOnce();
    page.upgrade({ phase: "hidden" });
    expect(page.findButton("Request admin")).toBeNull();
  });
});
