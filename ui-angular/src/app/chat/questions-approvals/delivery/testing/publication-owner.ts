import {
  GitHubPublicationOwner,
  type GitHubPublicationOptions,
  type GitHubPublicationView,
} from "@ui/lib/sessions/github-publication-owner.ts";
import { vi } from "vitest";
import {
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { options } from "./publication-state";

export * from "./publication-state";

/** The real owner of a publication, with a gateway that answers its first question. */
export async function createPublicationOwner(offered: GitHubPublicationOptions = options) {
  const request = vi.fn<RequestHandler>(async (method) => {
    if (method === "sessions.github.options") {
      return offered;
    }
    throw new Error(`Unexpected request: ${method}`);
  });
  const owner = new GitHubPublicationOwner({
    client: gatewayClient(request),
    target: { sessionKey: "agent:main:one", agentId: "main" },
    isCurrent: () => true,
    reserve: () => {},
    release: () => {},
    unbound: () => {},
  });
  const binding = owner.bind();
  binding.sync({
    canPublishShared: true,
    canPublishPersonal: true,
    personalReady: true,
    isPresented: () => true,
    isCurrent: () => true,
  });
  const view = (): GitHubPublicationView => {
    const current = binding.view();
    if (!current) {
      throw new Error("Nothing to publish");
    }
    return current;
  };
  await vi.waitFor(() => {
    if (view().activity !== null) {
      throw new Error("Still reading the accounts");
    }
  });
  return { request, view, subscribe: binding.subscribe };
}
