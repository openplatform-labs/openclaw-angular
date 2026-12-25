import { ApplicationRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT,
  type ControlUiSessionPullRequest,
  type ControlUiSessionPullRequestSnapshot,
} from "@openclaw-src/gateway/control-ui-contract.ts";
import { availableLinkPreviewReaders } from "@ui/app/link-reader-routing.ts";
import type { LinkReaderHovercardProvider } from "@ui/components/link-reader-hovercard.types.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { TEST_LINK_READER } from "@ui/test-helpers/link-reader.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { activityHello, createActivityContext, mountPart } from "../testing/activity-fixtures";
import { pullRequestPreview } from "./pull-request-preview";
import { ActivitySessionGit } from "./session-git";

const KEY = "agent:main:work";
const pullRequest: ControlUiSessionPullRequest = {
  number: 7,
  owner: "openclaw",
  repo: "openclaw",
  branch: "work",
  title: "Finish the work",
  url: "https://github.com/openclaw/openclaw/pull/7",
  state: "merged",
  author: { login: "octo cat" },
  additions: 12,
  deletions: 3,
};

it.each([
  ["open", "Open", "positive"],
  ["draft", "Draft", "neutral"],
  ["merged", "Merged", "accent"],
  ["closed", "Closed", "negative"],
] as const)("describes %s pull requests", (state, label, tone) => {
  expect(pullRequestPreview({ ...pullRequest, state })).toEqual({
    url: pullRequest.url,
    title: "Finish the work",
    subtitle: "openclaw/openclaw #7",
    badge: { label, tone },
    author: "octo cat",
    authorUrl: "https://github.com/octo%20cat",
    metadata: [
      { label: "", value: "+12", tone: "positive" },
      { label: "", value: "−3", tone: "negative" },
    ],
  });
});

it("leaves out what the list does not know", () => {
  const { author, additions, deletions, ...known } = pullRequest;
  expect([author, additions, deletions]).not.toContain(undefined);
  expect(pullRequestPreview(known)).toMatchObject({
    author: undefined,
    authorUrl: undefined,
    metadata: [],
  });
});

it("shows what is known about a pull request while its reader is asked", async () => {
  const hello = activityHello();
  const methods = ["controlUi.sessionPullRequests.subscribe", "github.preview", "github.detail"];
  const reader = {
    ...TEST_LINK_READER,
    linkReader: {
      ...TEST_LINK_READER.linkReader,
      detailMethod: "github.detail",
      previewMethod: "github.preview",
    },
  };
  const request = vi.fn((method: string) =>
    method === "github.preview" ? new Promise<unknown>(() => {}) : Promise.resolve({}),
  );
  const client = createTestGatewayClient(request);
  vi.spyOn(client, "connected", "get").mockReturnValue(true);
  const snapshot = createApplicationGatewaySnapshot({
    client,
    phase: "connected",
    hello: { ...hello, features: { methods, events: [] } },
  });
  Object.assign(snapshot, {
    pluginCapabilities: { methods, controlUiLinkReaders: [reader] },
  });
  const { gateway, publishEvent } = createApplicationGateway(snapshot);
  const readers = availableLinkPreviewReaders(gateway.snapshot);
  expect(readers).toHaveLength(1);
  const { root, settle, destroy } = await mountPart(
    ActivitySessionGit,
    createActivityContext(gateway),
    { sessionKey: KEY, agentId: "main" },
  );
  onTestFinished(destroy);
  const sessions: Record<string, ControlUiSessionPullRequestSnapshot> = {
    [KEY]: { status: "ready", rateLimited: false, pullRequests: [pullRequest] },
  };
  publishEvent({
    type: "event",
    event: CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT,
    payload: { sessions },
  });
  await settle();
  const provider = root.querySelector<LinkReaderHovercardProvider>(
    "openclaw-link-reader-hovercard-provider",
  )!;
  expect(provider).toMatchObject({
    client,
    readers,
    agentId: "main",
    sessionKey: KEY,
    previewSeeds: [pullRequestPreview(pullRequest)],
  });

  const link = provider.querySelector<HTMLAnchorElement>("a.activity-feed__pr")!;
  expect(link.href).toBe(pullRequest.url);
  link.focus();
  await vi.waitFor(() => {
    TestBed.inject(ApplicationRef).tick();
    const card = document.querySelector(".link-reader-hovercard");
    expect(card?.textContent).toContain("Finish the work");
    expect(card?.textContent).toContain("Merged");
  }, 5_000);
  expect(request).toHaveBeenCalledWith(
    "github.preview",
    expect.objectContaining({ url: pullRequest.url, agentId: "main" }),
    expect.anything(),
  );
});
