import { expect, it } from "vitest";
import { agentCreationRefusal } from "./agent-creation-access";
import { createIdentityContext, type IdentityContextOptions } from "./testing/identity-context";

const refusal = (options: IdentityContextOptions) =>
  agentCreationRefusal(createIdentityContext(options).context.gateway.snapshot);

it("says why nobody can create an agent", () => {
  expect(refusal({})).toBeNull();
  const reasons = [
    agentCreationRefusal(undefined),
    refusal({ phase: "reconnecting" }),
    refusal({ scopes: ["operator.read"] }),
    refusal({ methods: [] }),
  ];
  expect(reasons.every(Boolean)).toBe(true);
  expect(reasons[0]).toBe(reasons[1]);
  expect(new Set(reasons).size).toBe(3);
  expect(reasons[2]).toBe("You need admin access to create an agent.");
});
