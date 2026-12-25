import { readSidebarBrandPresentation, type SidebarBrandHost } from "./brand-presentation";

function host(fields: Partial<SidebarBrandHost>, assistantAvatar: string | null = null) {
  // SAFETY: the presentation reads only the members below.
  return {
    sidebarAgentsMode: "chip",
    nativeGatewaySnapshot: null,
    activeChipAgent: () => ({ agent: undefined, identity: null }),
    sessionDataContext: {
      theme: { branding: { brandName: "Product", brandIcon: "claw" } },
      config: {
        current: { assistantIdentity: { avatar: assistantAvatar }, environment: { label: "Test" } },
      },
    },
    ...fields,
  } as unknown as SidebarBrandHost;
}

it("names the product, the Gateway of the app, or the selected agent", () => {
  expect(readSidebarBrandPresentation(host({}))).toMatchObject({
    agentId: undefined,
    name: "Product",
    icon: "claw",
    avatar: null,
    environment: "Test",
  });
  // SAFETY: the presentation reads the id and the name of a Gateway.
  const nativeGatewaySnapshot = {
    currentId: "b",
    gateways: [
      { id: "a", name: "A" },
      { id: "b", name: " B " },
    ],
  } as SidebarBrandHost["nativeGatewaySnapshot"];
  expect(readSidebarBrandPresentation(host({ nativeGatewaySnapshot })).name).toBe("B");
  // SAFETY: the presentation reads the id and the name of an agent.
  const activeChipAgent = (() => ({
    agent: { id: "main", name: "Main" },
    identity: null,
  })) as unknown as SidebarBrandHost["activeChipAgent"];
  const agent = { nativeGatewaySnapshot, activeChipAgent };
  expect(readSidebarBrandPresentation(host(agent))).toMatchObject({
    agentId: "main",
    name: "Main",
  });
  expect(
    readSidebarBrandPresentation(host({ ...agent, sidebarAgentsMode: "roster" })),
  ).toMatchObject({
    agentId: undefined,
    name: "B",
  });
});
