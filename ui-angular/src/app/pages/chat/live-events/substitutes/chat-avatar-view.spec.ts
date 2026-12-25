import { computed } from "@angular/core";
import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { resolveChatAvatar, resolveForwardedAvatar } from "./chat-avatar-view";

const ORIGIN = "https://gateway.example.test";

beforeEach(() => setAvatarGatewayOrigin(ORIGIN, ["device-token"]));
afterEach(() => {
  setAvatarGatewayOrigin(null);
  vi.restoreAllMocks();
});

function mockImages(...urls: string[]) {
  const create = vi.spyOn(URL, "createObjectURL");
  for (const url of urls) {
    create.mockReturnValueOnce(url);
  }
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async () => new Response(new Uint8Array([1]), { headers: { "content-type": "image/png" } }),
    );
}

const assistant = (agentId: string, avatar: string | null) => ({ agentId, name: "Scout", avatar });

it("names an agent without a name in the reader's language", () => {
  expect(resolveChatAvatar({ role: "assistant" })).toMatchObject({
    kind: "agent",
    name: "Agent",
    image: null,
  });
});

it("loads an agent image with the device's credentials, once", async () => {
  const fetchImage = mockImages("blob:scout");
  const props = { role: "assistant", assistant: assistant("scout", "/avatar/scout?v=1") };
  const first = resolveChatAvatar(props);
  const second = resolveChatAvatar(props);
  expect(first.kind === "agent" && (await first.image)).toBe("blob:scout");
  expect(second.kind === "agent" && (await second.image)).toBe("blob:scout");
  expect(fetchImage).toHaveBeenCalledOnce();
  expect(fetchImage).toHaveBeenCalledWith(
    `${ORIGIN}/avatar/scout?v=1`,
    expect.objectContaining({ headers: { Authorization: "Bearer device-token" } }),
  );
});

it("requests nothing while media must not be read", () => {
  const fetchImage = mockImages();
  for (const props of [
    { role: "assistant", assistant: assistant("scout", "/avatar/scout?v=offline") },
    { role: "user", user: { name: "Ada", avatar: "/api/users/ada/avatar?v=offline" } },
    {
      role: "user",
      sender: { id: "bea", name: "Bea", profileAvatarUrl: "/api/users/bea/avatar?v=offline" },
    },
  ]) {
    resolveChatAvatar({ ...props, mediaReadAllowed: false });
  }
  expect(fetchImage).not.toHaveBeenCalled();
});

it("never shows a configured image for the system agent", () => {
  expect(
    resolveChatAvatar({ role: "assistant", assistant: assistant("openclaw", "blob:image") }),
  ).toMatchObject({ kind: "agent", agentId: "openclaw", image: null });
});

it("tells the author kinds apart", () => {
  expect(
    resolveChatAvatar({
      role: "user",
      sender: { id: "scout", name: "Scout", identity: { type: "agent", id: "scout" } },
    }).kind,
  ).toBe("agent-author");
  expect(resolveChatAvatar({ role: "user", sender: { id: "bea", name: "Bea" } })).toMatchObject({
    kind: "sender",
    label: "Bea",
    channelPhoto: null,
  });
  expect(resolveChatAvatar({ role: "user", user: { name: "Ada", avatar: "🦉" } })).toMatchObject({
    kind: "local-user-text",
    text: "🦉",
  });
  expect(resolveChatAvatar({ role: "tool" }).kind).toBe("role");
});

it("reads a forwarded agent from the list, and shows nothing for an unknown one", () => {
  const options = { agentId: "main", assistantName: "Main", agents: [{ id: "scout" }] };
  expect(resolveForwardedAvatar({ options })).toBeNull();
  expect(resolveForwardedAvatar({ agentId: "gone", options })).toBeNull();
  expect(resolveForwardedAvatar({ agentId: "scout", options })).toMatchObject({ name: "scout" });
  expect(resolveForwardedAvatar({ agentId: "main", options })).toMatchObject({ name: "Main" });
});

it("loads the image again when the gateway credentials change", async () => {
  const fetchImage = mockImages("blob:old", "blob:new");
  const avatar = computed(() =>
    resolveChatAvatar({ role: "assistant", assistant: assistant("scout", "/avatar/scout?v=2") }),
  );
  const image = async () => {
    const value = avatar();
    return value.kind === "agent" ? value.image : undefined;
  };
  expect(await image()).toBe("blob:old");
  setAvatarGatewayOrigin(ORIGIN, ["new-token"]);
  expect(await image()).toBe("blob:new");
  expect(fetchImage).toHaveBeenLastCalledWith(
    `${ORIGIN}/avatar/scout?v=2`,
    expect.objectContaining({ headers: { Authorization: "Bearer new-token" } }),
  );
});
