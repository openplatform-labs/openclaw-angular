import {
  type Answer,
  type Answers,
  type ErrorCode,
  isRecord,
  type Json,
  Refusal,
} from "./answers/kit.ts";
import type { GatewayRealm, MockGateway, RealmSocket } from "./gateway-realm.ts";

type Frame = { type?: unknown; id?: unknown; ok?: unknown; payload?: unknown; error?: unknown };

/** A client inside the server, so that an answer can use what the original mock knows. */
export function createInnerClient(realm: GatewayRealm, url: string) {
  const waiting = new Map<string, (frame: Frame) => void>();
  let socket: RealmSocket | undefined;
  let last = 0;
  const open = () => {
    socket = realm.connect(url);
    socket.onmessage = ({ data }) => {
      const frame: Frame = JSON.parse(data);
      if (frame.type === "res" && typeof frame.id === "string") waiting.get(frame.id)?.(frame);
    };
    return new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  };
  const opened = open();
  return async (method: string, params: Json = {}): Promise<Json> => {
    await opened;
    const id = `inner-${++last}`;
    const frame = await new Promise<Frame>((resolve) => {
      waiting.set(id, resolve);
      socket?.send(JSON.stringify({ type: "req", id, method, params }));
    });
    waiting.delete(id);
    if (frame.ok !== true) {
      const { code, message, details } = isRecord(frame.error) ? frame.error : {};
      throw new Refusal(
        String(message ?? `${method} failed`),
        // SAFETY: the original mock and the answers refuse with the codes of the protocol.
        (code as ErrorCode | undefined) ?? "UNAVAILABLE",
        isRecord(details) ? details : undefined,
      );
    }
    return isRecord(frame.payload) ? frame.payload : {};
  };
}

async function answered(answer: Answer, params: unknown, emit: Parameters<Answer>[1]) {
  try {
    return await answer(isRecord(params) ? params : {}, emit);
  } catch (error) {
    if (!(error instanceof Refusal)) {
      console.error("[mock-gateway]", error);
      return { __mockError: { code: "UNAVAILABLE", message: "The mock gateway failed." } };
    }
    const { code, message, details } = error;
    return { __mockError: { code, message, ...(details ? { details } : {}) } };
  }
}

export function installAnswers(gateway: MockGateway, answers: Answers): void {
  for (const [method, answer] of Object.entries(answers)) {
    gateway.setRequestHandler(method, ({ params, respond, emit }) => {
      void answered(answer, params, emit).then(respond);
    });
  }
}
