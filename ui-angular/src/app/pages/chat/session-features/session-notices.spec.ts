import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChatRunError } from "@ui/lib/chat/chat-types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import {
  chatGptUsageLimitKind,
  createUsageLimit,
  pendingApproval,
  voiceApiKeyMessage,
} from "./session-notices";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a ChatGPT usage limit", () => {
  const failure = (kind: ChatRunError["kind"], runId: string): ChatRunError => ({
    kind,
    runId,
    summary: "limit",
  });

  function fixture(error: ChatRunError | null = null) {
    const source = signal<{ sessionKey: string; error: ChatRunError | null }>({
      sessionKey: "agent:main:main",
      error,
    });
    return { source, limit: createUsageLimit(source) };
  }

  it("opens by itself once for each failed run", () => {
    const { source, limit } = fixture();
    expect([limit.open(), limit.view(), limit.runId()]).toEqual([false, null, undefined]);
    source.set({
      sessionKey: "agent:main:main",
      error: failure("chatgpt_consumer_usage_limit", "one"),
    });
    expect(limit.open()).toBe(true);
    expect(limit.view()).toMatchObject({ request: null, manageUrl: expect.any(String) });
    limit.close();
    expect(limit.open()).toBe(false);
    expect(limit.runId()).toBe("one");
    source.update((value) => ({ ...value }));
    expect(limit.open()).toBe(false);
    limit.reopen();
    expect(limit.open()).toBe(true);
    limit.close();
    source.update((value) => ({
      ...value,
      error: failure("chatgpt_consumer_usage_limit", "two"),
    }));
    expect(limit.open()).toBe(true);
  });

  it("copies the request for the administrator of a business plan", async () => {
    const write = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: write } });
    const { limit } = fixture(failure("chatgpt_business_usage_limit", "one"));
    const request = limit.view()?.request;
    expect(request).toBeTruthy();
    expect(limit.view()?.manageUrl).toBeNull();
    await limit.copyRequest();
    expect(write).toHaveBeenCalledExactlyOnceWith(request);
    expect(limit.view()?.copyState).toBe("copied");
  });

  it("leaves other errors to the transcript", () => {
    expect(chatGptUsageLimitKind(failure("state_contention", "one"))).toBeNull();
    expect(chatGptUsageLimitKind(null)).toBeNull();
  });
});

it("ends the wait for an approval when it expires", () => {
  vi.useFakeTimers();
  const approval = signal<{ expiresAtMs: number } | null>({ expiresAtMs: Date.now() + 5_000 });
  const pending = createPageInjector().runInContext(() => pendingApproval(approval));
  TestBed.tick();
  expect(pending()).toBe(true);
  vi.advanceTimersByTime(4_000);
  expect(pending()).toBe(true);
  vi.advanceTimersByTime(1_000);
  expect(pending()).toBe(false);
  approval.set({ expiresAtMs: Date.now() + 5_000 });
  expect(pending()).toBe(true);
  approval.set(null);
  expect(pending()).toBe(false);
});

it("names the API key that a voice feature needs", () => {
  expect(voiceApiKeyMessage("talk", "openai")).toContain("OpenAI");
  expect(voiceApiKeyMessage("dictation", "deepgram")).toMatch(/deepgram/iu);
});
