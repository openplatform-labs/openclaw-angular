import type { ErrorCode } from "../../generated/repo/packages/gateway-protocol/src/gateway-error-codes.d.ts";

export type { ErrorCode };
export type Params = Record<string, unknown>;
export type Emit = (event: string, payload: unknown) => void;
export type Answer = (params: Params, emit: Emit) => unknown;
/** What an area answers, by method. An answer may be a promise. */
export type Answers = Record<string, Answer>;

export type Json = Record<string, unknown>;

/** What the areas share. All clients see the same state, and it ends with the server. */
export type World = {
  /** When the mock started. Times in the answers are relative to it. */
  readonly now: number;
  /** The prepared answers of the original mock, by method. */
  readonly prepared: Readonly<Record<string, unknown>>;
  /** Asks the mock as a client would, for example for the configuration. */
  ask(method: string, params?: Params): Promise<Json>;
  /** The prepared answer of a method that an area answers too. */
  original(method: string, params?: Params): Promise<Json>;
  /** Changes a prepared answer, for the parts of the original mock that read it themselves. */
  set(method: string, answer: unknown): void;
};

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** An answer that refuses the request, as the gateway does. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  readonly details: Json | undefined;

  constructor(message: string, code: ErrorCode = "INVALID_REQUEST", details?: Json) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

export const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function text(params: Params, name: string): string {
  const value = params[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Refusal(`invalid params: must have required property '${name}'`);
  }
  return value;
}

export const optionalText = (params: Params, name: string): string | undefined => {
  const value = params[name];
  return typeof value === "string" && value !== "" ? value : undefined;
};

export const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry) => typeof entry === "string") : [];

/** A stable fake digest: 64 hexadecimal digits. */
export function digest(value: string): string {
  let hash = 0x811c9dc5;
  let result = "";
  for (let round = 0; round < 8; round++) {
    for (const character of `${round}${value}`) {
      hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 0x01000193) >>> 0;
    }
    result += hash.toString(16).padStart(8, "0");
  }
  return result;
}

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
