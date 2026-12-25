import { SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD } from "@openclaw-src/gateway/control-ui-contract.ts";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import {
  SESSION_MENU_OPEN_EVENT,
  sessionProgressHoverTargetFromEvent,
} from "@ui/components/session-progress-hovercard-target.ts";
import { sessionProgressCardsForGateway } from "@ui/lib/session-progress-cards.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { point } from "../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { createHovercard } from "./testing/hovercard-fixture";

/**
 * Port of ui/src/components/session-progress-hovercard-target.test.ts and of the parts of
 * session-progress-hovercard-provider.browser.test.ts and session-progress-hovercard.browser.test.ts
 * that need no layout.
 */

const KEY = "agent:research:main";
const getPortal = () => document.querySelector<HTMLElement>(".session-progress-hovercard");
const portalText = () => getPortal()?.textContent;

/** Lets the code of the card load, answers arrive and Angular render. */
async function turn(ms = 0): Promise<void> {
  if (vi.isFakeTimers()) {
    await vi.advanceTimersByTimeAsync(ms);
  } else {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  TestBed.tick();
}

const eventually = (check: () => void) =>
  vi.waitFor(async () => {
    await turn();
    check();
  });
const expectPortalText = (text: string) => eventually(() => expect(portalText()).toContain(text));

beforeEach(async () => {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(hover: hover)",
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // The provider loads it on the first intent; the delays below start after that.
  await import("./session-progress-hovercard");
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sessionProgressHoverTargetFromEvent", () => {
  it.each([
    ["a chat link", "a", "markdown-session-link", "", true],
    ["a sidebar row", "div", "sidebar-recent-session", "", true],
    ["unrelated data", "button", "custom-session-control", "", false],
    ["touch input", "div", "sidebar-recent-session", "touch", false],
  ] as const)(
    "matches nested targets only for supported input: %s",
    (_label, tag, className, pointerType, accepts) => {
      const host = document.body.appendChild(document.createElement("div"));
      const candidate = host.appendChild(document.createElement(tag));
      candidate.className = className;
      candidate.dataset["sessionKey"] = "agent:main:other-session";
      let matched: HTMLElement | null = null;
      host.addEventListener("pointerover", (event) => {
        matched = sessionProgressHoverTargetFromEvent(event);
      });
      point(candidate.appendChild(document.createElement("span")), "pointerover", { pointerType });
      expect(matched).toBe(accepts ? candidate : null);
    },
  );
});

describe("session progress hovercard ownership", () => {
  it("reads row facts through its sidebar input without a sidebar in the document", async () => {
    const h = await createHovercard({
      sessionKey: KEY,
      triggerKind: "markdown",
      rowDetails: { label: "Referenced session facts" },
      sidebar: false,
    });
    h.focus();
    await expectPortalText("Referenced session facts");
    expect(getPortal()?.getAttribute("aria-label")).toBeTruthy();
  });

  it.each([
    [
      "rate-limited",
      "GitHub is limiting requests. Pull request status may be out of date until the limit resets.",
    ],
    [
      "unavailable",
      "Couldn’t refresh pull request status. If you have a pull request link, check GitHub for the latest.",
    ],
  ] as const)(
    "updates a held hovercard when only PR lookup status becomes %s",
    async (status, warning) => {
      const h = await createHovercard({ sessionKey: KEY });
      h.focus();
      await expectPortalText("research progress");
      const portal = getPortal();
      const notice = () => portal?.querySelector('.session-hovercard__more[role="status"]');
      h.emitPullRequestStatus("ready");
      await turn();
      expect(notice()).toBeNull();
      h.emitPullRequestStatus(status);
      await turn();
      expect(notice()?.textContent?.trim()).toBe(warning);
      h.emitPullRequestStatus("ready");
      await turn();
      expect(notice()).toBeNull();
      expect(getPortal()).toBe(portal);
    },
  );

  it("updates location facts in a held hovercard", async () => {
    const h = await createHovercard({ sessionKey: KEY });
    h.updateRow({ placementProviderId: "cloud-a", placementProfileId: "standard" });
    h.focus();
    await expectPortalText("cloud-a · standard");
    const portal = getPortal();
    h.updateRow({ placementProfileId: "large" });
    await turn();
    expect(portal?.textContent).toContain("cloud-a · large");
    expect(getPortal()).toBe(portal);
  });

  it.each([true, false])(
    "removes denied progress from a held hovercard while retaining transient failures (denied: %s)",
    async (denied) => {
      const h = await createHovercard({ sessionKey: KEY });
      h.focus();
      await expectPortalText("research progress");
      const error = denied
        ? new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "Participation required",
            details: { code: "SESSION_PARTICIPATION_REQUIRED" },
          })
        : new Error("Temporary connection failure");
      h.request.mockRejectedValueOnce(error);
      h.emitProgressChange();
      await eventually(() =>
        expect(sessionProgressCardsForGateway(h.gateway).getError({ sessionKey: KEY })).toBe(
          denied ? "access-denied" : "unavailable",
        ),
      );
      expect(portalText()).toContain("research session");
      if (denied) {
        expect(portalText()).not.toContain("research progress");
      } else {
        expect(portalText()).toContain("research progress");
      }
    },
  );

  it.each([
    ["global", "agent:research:global", "research"],
    ["agent:other:main", "agent:other:main", "other"],
  ])(
    "uses the hovered session owner for progress and PR data: %s",
    async (sessionKey, artifactKey, agentId) => {
      const h = await createHovercard({ sessionKey });
      h.focus();
      await eventually(() => {
        expect(h.request).toHaveBeenCalledWith("progressCard.get", {
          sessionKey,
          ...(sessionKey === "global" ? { agentId } : {}),
        });
        expect(h.request).toHaveBeenCalledWith(
          SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
          expect.objectContaining({ sessionKeys: [artifactKey] }),
          { timeoutMs: 30_000, signal: expect.any(AbortSignal) },
        );
      });
      await expectPortalText(`${agentId} progress`);
    },
  );

  it("retires a removed provider while its progress request is pending", async () => {
    const h = await createHovercard({ holdProgress: true });
    h.focus();
    await eventually(() =>
      expect(h.request).toHaveBeenCalledWith("progressCard.get", expect.anything()),
    );
    h.unmount();
    await h.releaseProgress();
    await turn();
    expect(getPortal()).toBeNull();
    const requests = h.request.mock.calls.length;
    h.focus();
    await turn();
    expect(h.request).toHaveBeenCalledTimes(requests);
  });

  it("retires an in-flight global hover when the sidebar owner changes", async () => {
    const h = await createHovercard({ holdProgress: true });
    h.focus();
    await eventually(() =>
      expect(h.request).toHaveBeenCalledWith("progressCard.get", expect.anything()),
    );
    await expectPortalText("research session");
    h.select("main");
    expect(getPortal()).toBeNull();
    h.focus();
    await expectPortalText("main progress");
    await h.releaseProgress();
    await turn();
    expect(portalText()).not.toContain("research progress");
    expect(h.request).toHaveBeenCalledWith("progressCard.get", {
      sessionKey: "global",
      agentId: "main",
    });
  });

  it("shows late progress for a focused session outside the sidebar list", async () => {
    const h = await createHovercard({ sessionKey: KEY, holdProgress: true, known: false });
    h.trigger.focus();
    await eventually(() => expect(h.getReads()).toBe(1));
    await turn(20);
    expect(getPortal()).toBeNull();
    await h.releaseProgress();
    await expectPortalText("research progress");
    expect(document.activeElement).toBe(h.trigger);
  });

  it("settles an empty focused preview without mounting it again", async () => {
    const h = await createHovercard({ sessionKey: KEY, card: null, known: false });
    let mounts = 0;
    const observer = new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (node instanceof Element && node.matches(".session-progress-hovercard")) {
          mounts += 1;
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      h.trigger.focus();
      await eventually(() => expect(mounts).toBe(attempt));
      await turn(40);
      expect(mounts).toBe(attempt);
      expect(getPortal()).toBeNull();
      expect(document.activeElement).toBe(h.trigger);
      h.trigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      h.trigger.blur();
      await turn(150);
    }
    observer.disconnect();
  });

  it("opens a person's activity from the card and closes", async () => {
    const h = await createHovercard({
      sessionKey: KEY,
      rowDetails: {
        createdActor: {
          type: "human",
          id: "alice",
          identity: { type: "profile", id: "alice" },
          label: "Alice",
        },
      },
    });
    h.focus();
    await expectPortalText("Alice");
    getPortal()!
      .querySelector<HTMLAnchorElement>("a.person-activity-link")!
      .dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(h.navigate).toHaveBeenCalledWith(
      "activity",
      expect.objectContaining({ pathname: "/activity/alice" }),
    );
    expect(getPortal()).toBeNull();
  });
});

describe("session progress hovercard intent", () => {
  it("opens after a rest of the mouse, at once for the next row, and closes after it left", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const h = await createHovercard({ sessionKey: KEY });
    // jsdom has no pointer: `:hover` is what the loader asks before it repeats the event.
    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector) {
      return selector === ":hover" ? this === h.row : matches.call(this, selector);
    });
    point(h.trigger, "pointerover");
    await turn(400);
    expect(getPortal()).toBeNull();
    await turn(60);
    expect(getPortal()?.dataset["open"]).toBe("true");
    expect(portalText()).toContain("research session");

    point(h.trigger, "pointerout", { relatedTarget: document.body });
    await turn(60);
    expect(getPortal()?.dataset["open"]).toBe("true");
    await vi.waitFor(async () => {
      await turn(20);
      expect(getPortal()?.dataset["open"]).not.toBe("true");
    });
    await turn(160);
    expect(getPortal()).toBeNull();

    point(h.trigger, "pointerover");
    await turn(90);
    expect(getPortal()?.dataset["instant"]).toBe("true");
  });

  it("ignores touch and a device without a mouse", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const h = await createHovercard({ sessionKey: KEY });
    point(h.trigger, "pointerover", { pointerType: "touch" });
    await turn(600);
    expect(getPortal()).toBeNull();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    point(h.trigger, "pointerover");
    await turn(600);
    expect(getPortal()).toBeNull();
    expect(h.request).not.toHaveBeenCalled();
  });

  it.each([
    ["a click on the session", (row: HTMLElement) => row.click()],
    [
      "the menu of a session",
      (row: HTMLElement) =>
        row.dispatchEvent(new CustomEvent(SESSION_MENU_OPEN_EVENT, { bubbles: true })),
    ],
    [
      "Escape",
      (row: HTMLElement) =>
        row
          .querySelector("a")!
          .dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
          ),
    ],
    ["the removal of the row", (row: HTMLElement) => row.remove()],
  ])("closes on %s", async (_label, act) => {
    const h = await createHovercard({ sessionKey: KEY });
    h.trigger.focus();
    await expectPortalText("research progress");
    act(h.row);
    await turn();
    expect(getPortal()).toBeNull();
  });

  it("keeps the focus in the card when the focused pull request stays", async () => {
    const h = await createHovercard({ sessionKey: KEY });
    h.trigger.focus();
    await expectPortalText("research progress");
    const pullRequest = (number: number) => ({
      owner: "example",
      repo: "project",
      branch: "feature",
      number,
      title: `Request ${number}`,
      url: `https://github.com/example/project/pull/${number}`,
      state: "open",
    });
    const publish = (numbers: number[]) => h.emitPullRequests(numbers.map(pullRequest));
    publish([1, 2]);
    await turn();
    const links = () => [
      ...getPortal()!.querySelectorAll<HTMLAnchorElement>(".session-hovercard__pr-row"),
    ];
    links()[1]!.focus();
    publish([2, 3]);
    await turn();
    expect((document.activeElement as HTMLAnchorElement).href).toBe(pullRequest(2).url);
    publish([]);
    await turn();
    expect(document.activeElement).toBe(h.trigger);
    expect(getPortal()).not.toBeNull();
  });
});

describe("SessionProgressHovercardProvider", () => {
  it("gives neutral code the context and the titles of links", async () => {
    const h = await createHovercard({ sessionKey: KEY });
    expect(h.provider.context.gateway).toBe(h.gateway);
    expect(h.provider.style.display).toBe("contents");
    expect(h.trigger.closest("openclaw-session-progress-hovercard-provider")).toBe(h.provider);
    expect(h.provider.readSessionLinkTitle(KEY, "")).toBe("Listed session");
  });
});
