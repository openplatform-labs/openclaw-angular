import type { SessionsDeleteResult } from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import { type Answers, isRecord, type Json, Refusal, text, type World } from "./kit.ts";

/** A prepared list without the rows of deleted sessions. It may hold several lists, as `cases`. */
function withoutRows(answer: unknown, deleted: ReadonlySet<string>): unknown {
  if (!isRecord(answer)) return answer;
  if (Array.isArray(answer.cases)) {
    return {
      ...answer,
      cases: answer.cases.map((entry: Json) => ({
        ...entry,
        response: withoutRows(entry.response, deleted),
      })),
    };
  }
  if (!Array.isArray(answer.sessions)) return answer;
  const sessions = answer.sessions.filter((row: Json) => !deleted.has(String(row.key)));
  const gone = answer.sessions.length - sessions.length;
  const less = (name: "count" | "totalCount") => {
    const count = answer[name];
    return typeof count === "number" ? { [name]: count - gone } : {};
  };
  return { ...answer, sessions, ...less("count"), ...less("totalCount") };
}

/** Deleting sessions. The lists and all other changes come from the original mock. */
export function sessionAnswers(world: World): Answers {
  const deleted = new Set<string>();

  return {
    "sessions.delete": async (params, emit) => {
      const key = text(params, "key");
      const { session } = await world.ask("sessions.describe", { key });
      const found = isRecord(session) && !deleted.has(key);
      if (params.archivedOnly === true && found && session.archived !== true) {
        throw new Refusal(`Session "${key}" is not archived.`);
      }
      const list = world.prepared["sessions.list"];
      if (!list) throw new Refusal("This fixture cannot delete sessions.", "UNAVAILABLE");
      if (found) {
        deleted.add(key);
        world.set("sessions.list", withoutRows(list, deleted));
        emit("sessions.changed", { sessionKey: key, reason: "delete", ts: Date.now() });
      }
      return { ok: true, key, deleted: found, archived: [] } satisfies SessionsDeleteResult;
    },
  };
}
