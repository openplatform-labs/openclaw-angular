import type {
  PortalCloseResult,
  PortalListResult,
  PortalOpenResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  digest,
  type Emit,
  HOUR,
  MINUTE,
  optionalText,
  Refusal,
  text,
  type World,
} from "./kit.ts";

type Portal = PortalOpenResult;
type Closed = NonNullable<PortalListResult["closedPermanent"]>[number];

/**
 * The previews are pages of this server, because the frame of the page needs an address that
 * answers.
 */
export function portalAnswers(world: World, origin: string): Answers {
  const { now } = world;
  const portal = (
    port: number,
    title: string,
    createdAtMs: number,
    more: Partial<Portal> = {},
  ): Portal => {
    const id = `portal-${port}`;
    const tokenQuery = `token=${digest(id).slice(0, 24)}`;
    const path = more.path ?? "/";
    return {
      id,
      title,
      port,
      listenPort: port + 30_000,
      tokenQuery,
      url: `${origin}/mock-portal/${port}${path}${path.includes("?") ? "&" : "?"}${tokenQuery}`,
      publicUrl: `${origin}/mock-portal/${port}${path}`,
      exposure: { kind: "loopback-only", browserReachability: "unverified" },
      createdAtMs,
      ...more,
    };
  };
  let portals: Portal[] = [
    portal(4173, "Release dashboard", now - 25 * MINUTE, {
      description: "The build of the release branch",
      origin: "agent:main:main",
    }),
    portal(8080, "Documentation", now - 3 * HOUR, {
      path: "/guide",
      permanent: { name: "docs" },
    }),
  ];
  let closed: Closed[] = [
    { name: "storybook", title: "Component gallery", port: 6006, description: "Started by hand" },
  ];
  const changed = (emit: Emit) => emit("portal.changed", { portals });

  return {
    "portal.list": () => ({ portals, closedPermanent: closed }) satisfies PortalListResult,
    "portal.close": (params, emit) => {
      const found = portals.find((entry) => entry.id === text(params, "id"));
      if (found) {
        portals = portals.filter((entry) => entry !== found);
        if (found.permanent) {
          const { title, port, description, permanent } = found;
          closed = [...closed, { ...permanent, title, port, description }];
        }
        changed(emit);
      }
      return { closed: found !== undefined } satisfies PortalCloseResult;
    },
    "portal.open": (params, emit) => {
      const { port } = params;
      if (typeof port !== "number") throw new Refusal("invalid params: port must be integer");
      const known = closed.find((entry) => entry.port === port);
      const opened = portal(
        port,
        optionalText(params, "title") ?? known?.title ?? `Port ${port}`,
        Date.now(),
        {
          description: optionalText(params, "description") ?? known?.description,
          path: optionalText(params, "path"),
          ...(known ? { permanent: { name: known.name, icon: known.icon } } : {}),
        },
      );
      closed = closed.filter((entry) => entry !== known);
      portals = [...portals.filter((entry) => entry.id !== opened.id), opened];
      changed(emit);
      return opened;
    },
  };
}
