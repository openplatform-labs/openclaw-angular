import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { t } from "@ui/i18n/index.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  MockDictationAudioContext,
  type MockAudioProcessor,
} from "@ui/pages/chat/talk/input.test-support.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { createComposerDictationState } from "./composer-dictation-state";
import { createComposerPage, stubStorage } from "./testing/composer-page";

type ClientListener = (event: { type: "event"; event: string; payload: unknown }) => void;

let getUserMedia: ReturnType<typeof vi.fn>;
let stopTrack: ReturnType<typeof vi.fn>;
let processors: MockAudioProcessor[];

beforeEach(() => {
  stubStorage();
  processors = [];
  stopTrack = vi.fn();
  const track = () => Object.assign(new EventTarget(), { stop: stopTrack });
  getUserMedia = vi.fn(async () => ({ getTracks: () => [track()] }));
  vi.stubGlobal(
    "AudioContext",
    class extends MockDictationAudioContext {
      override createScriptProcessor() {
        const processor = super.createScriptProcessor();
        processors.push(processor);
        return processor;
      }
    },
  );
  vi.stubGlobal(
    "Audio",
    class extends EventTarget {
      src = "";
      play = async () => undefined;
      pause = () => undefined;
      load = () => undefined;
      removeAttribute = () => undefined;
    },
  );
  const mediaDevices = Object.assign(new EventTarget(), {
    getUserMedia,
    enumerateDevices: async () => [
      { kind: "audioinput", deviceId: "usb", label: "USB microphone", groupId: "" },
    ],
  });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: mediaDevices });
  return () => {
    Reflect.deleteProperty(navigator, "mediaDevices");
    vi.restoreAllMocks();
  };
});

/** Stands in for the voice conversation, whose transports the test bundle cannot load. */
function voice() {
  const listeners = new Set<() => void>();
  let snapshot = { realtimeTalkActive: false };
  return {
    get snapshot() {
      return snapshot;
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    talk(active: boolean) {
      snapshot = { realtimeTalkActive: active };
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

function setup(
  respond: (method: string) => unknown = () => ({ ok: true }),
  context: Partial<ApplicationContext> = {},
  hello?: GatewayHelloOk,
) {
  const conversation = voice();
  const page = createComposerPage({
    context,
    hello,
    // SAFETY: dictation reads only the snapshot and its changes.
    fields: { realtimeTalk: conversation as unknown as ChatPageHost["realtimeTalk"] },
    respond: (method) => {
      if (method === "talk.session.create") {
        const failure = respond(method);
        return failure instanceof Error
          ? Promise.reject(failure)
          : {
              sessionId: "dictation-1",
              transcriptionSessionId: "dictation-1",
              audio: { inputEncoding: "g711_ulaw", inputSampleRateHz: 8000 },
            };
      }
      return method === "talk.catalog"
        ? { realtime: { ready: true }, transcription: { ready: true } }
        : respond(method);
    },
  });
  const listeners = new Set<ClientListener>();
  vi.spyOn(page.client, "addEventListener").mockImplementation((listener) => {
    // SAFETY: the test emits only the Talk events that dictation reads.
    listeners.add(listener as unknown as ClientListener);
    return () => listeners.delete(listener as unknown as ClientListener);
  });
  vi.spyOn(page.client, "connected", "get").mockReturnValue(true);
  Object.defineProperty(page.client, "auth", {
    value: { role: "operator", scopes: ["operator.admin"], recoveryScope: "test-recovery-scope" },
  });
  const target = vi.spyOn(page.composer.controller.persistence, "dictationRecovery");
  const presented = signal(true);
  const dismissTalkError = vi.fn();
  const dictation = runInInjectionContext(page.injector, () =>
    createComposerDictationState({
      state: page.state,
      composer: page.composer,
      nativeConversation: () => true,
      presented,
      dismissTalkError,
    }),
  );
  TestBed.tick();
  const emit = (payload: Record<string, unknown>) => {
    for (const listener of listeners) {
      listener({
        type: "event",
        event: "talk.event",
        payload: { transcriptionSessionId: "dictation-1", ...payload },
      });
    }
    TestBed.tick();
  };
  const hear = (text: string, final = false) =>
    emit(final ? { type: "transcript", text, final } : { type: "partial", text });
  /** The provider has sent all it heard. */
  const end = () => emit({ type: "close" });
  const listen = async () => {
    expect(dictation.start()).toBe(true);
    await vi.waitFor(() => {
      expect(listeners.size).toBeGreaterThan(0);
      expect(processors.at(-1)?.onaudioprocess).toBeTruthy();
    });
    expect(dictation.snapshot()).toMatchObject({ active: true, connecting: true });
    processors.at(-1)?.onaudioprocess?.({
      inputBuffer: { getChannelData: () => new Float32Array([0, 1, -1]) },
    });
    expect(dictation.snapshot()).toMatchObject({ active: true, connecting: false });
    TestBed.tick();
  };
  const requested = () => page.request.mock.calls.map(([method]) => method);
  return {
    ...page,
    conversation,
    dictation,
    dismissTalkError,
    target,
    presented,
    end,
    hear,
    listen,
    requested,
  };
}

describe("dictating", () => {
  it("previews the words at the caret and adds them to the draft when it finishes", async () => {
    const { composer, dictation, dismissTalkError, end, hear, listen, textarea, type } = setup();
    type("Before  after");
    textarea.setSelectionRange(7, 7);
    const revision = composer.editRevision();
    await listen();
    expect(dictation.snapshot()).toMatchObject({ locksComposer: true, recordingAudio: false });
    expect(composer.editRevision()).toBeGreaterThan(revision);
    expect(dismissTalkError).toHaveBeenCalled();
    hear("spoken words");
    expect(textarea.value).toBe("Before spoken words after");
    expect(composer.draft()).toBe("Before  after");

    const finished = dictation.finish();
    hear("Spoken words.", true);
    end();
    await expect(finished).resolves.toBe(true);
    TestBed.tick();
    expect(composer.draft()).toBe("Before Spoken words. after");
    expect(textarea.value).toBe("Before Spoken words. after");
    expect(textarea.selectionStart).toBe("Before Spoken words.".length);
    expect(dictation.snapshot()).toMatchObject({ active: false, locksComposer: false });
    expect(stopTrack).toHaveBeenCalled();
  });

  it.each(["cancel", "Escape", "another session"])("discards the words on %s", async (how) => {
    const { composer, dictation, hear, listen, requested, state, textarea, type } = setup();
    type("Draft");
    await listen();
    hear("discard me");
    expect(textarea.value).toBe("Draft discard me");
    if (how === "cancel") {
      dictation.cancel();
    } else if (how === "Escape") {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    } else {
      state.sessionKey = "agent:main:other";
    }
    TestBed.tick();
    expect(dictation.snapshot().active).toBe(false);
    hear("Too late", true);
    expect([composer.draft(), textarea.value]).toEqual(["Draft", "Draft"]);
    await vi.waitFor(() => expect(requested()).toContain("talk.session.close"));
  });

  it("reports that a dictated draft is complete and may be sent", async () => {
    const { composer, dictation, end, hear, listen } = setup();
    await listen();
    hear("Send this", true);
    const finished = dictation.finishForSend();
    end();
    await expect(finished).resolves.toBe(true);
    expect(composer.draft()).toBe("Send this");
  });

  it("does not start while disconnected or in a conversation by voice", () => {
    const { conversation, dictation, state } = setup();
    state.connected = false;
    TestBed.tick();
    expect(dictation.start()).toBe(false);
    state.connected = true;
    TestBed.tick();
    conversation.talk(true);
    TestBed.tick();
    expect(dictation.start()).toBe(false);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("explains a failed start until it is dismissed or tried again", async () => {
    const { composer, dictation, type } = setup(() => new Error("No transcription provider"));
    type("Draft");
    dictation.start();
    await vi.waitFor(() => expect(dictation.snapshot().error).not.toBeNull());
    const { error } = dictation.snapshot();
    expect(error).toContain("No transcription provider");
    expect(error).toContain(t("chat.composer.dictationStartRecovery"));
    expect(composer.draft()).toBe("Draft");
    dictation.dismissError();
    expect(dictation.snapshot().error).toBeNull();
  });

  it("stops when its page is left", async () => {
    const { leave, listen, requested } = setup();
    await listen();
    leave();
    expect(stopTrack).toHaveBeenCalled();
    await vi.waitFor(() => expect(requested()).toContain("talk.session.close"));
  });
});

describe("text of an interrupted dictation", () => {
  const recoverable = gatewayHello(["talk.dictation.recovery"]);

  it("is looked up for the shown conversation's saved draft", () => {
    const { presented, state, target } = setup(undefined, {}, recoverable);
    state.currentSessionId = "session-a";
    TestBed.tick();
    expect(target).toHaveBeenLastCalledWith("session-a", expect.any(Function));
    const eligible = target.mock.lastCall?.[1];
    expect(eligible?.()).toBe(true);
    presented.set(false);
    expect(eligible?.()).toBe(false);
    presented.set(true);
    state.currentSessionId = "session-b";
    expect(eligible?.()).toBe(false);
  });

  it.each(["old Gateway", "private", "archived", "no session"])(
    "is not looked up: %s",
    (reason) => {
      const { state, target } = setup(
        undefined,
        {},
        reason === "old Gateway" ? gatewayHello() : recoverable,
      );
      target.mockClear();
      if (reason === "private") {
        state.selectedChatSessionIncognito = true;
      } else if (reason === "archived") {
        state.selectedChatSessionArchived = true;
      }
      state.currentSessionId = reason === "no session" ? null : "session-a";
      state.connected = false;
      TestBed.tick();
      expect(target).not.toHaveBeenCalled();
    },
  );
});

describe("microphones", () => {
  it("lists the devices and saves the chosen one", async () => {
    const { dictation } = setup();
    await vi.waitFor(() => expect(dictation.microphone().dictationStatus).toBe("ready"));
    dictation.openMicrophones(false);
    expect(dictation.microphone()).toMatchObject({ open: true, loading: true });
    await vi.waitFor(() => expect(dictation.microphone().loading).toBe(false));
    expect(dictation.microphone().devices).toMatchObject([{ deviceId: "usb" }]);
    dictation.selectMicrophone(" usb ");
    expect(dictation.microphone().open).toBe(false);
    expect(loadSettings().realtimeTalkInputDeviceId).toBe("usb");
    dictation.selectMicrophone("");
    expect(loadSettings().realtimeTalkInputDeviceId).toBeUndefined();
  });

  it("no longer calls them ready when the connection is lost", async () => {
    const { dictation, state } = setup();
    await vi.waitFor(() => expect(dictation.microphone().dictationStatus).toBe("ready"));
    state.connected = false;
    TestBed.tick();
    expect(dictation.microphone()).toMatchObject({
      canConfigure: true,
      realtimeStatus: "unknown",
      dictationStatus: "unknown",
    });
  });

  it("opens the settings of the provider that lacks a key", () => {
    const navigate = vi.fn();
    const set = vi.fn();
    const { dictation } = setup(undefined, {
      navigate,
      settingsAgentSelection: {
        state: { selectedId: null, scopeId: null },
        intentRevision: 0,
        set,
        setScope: vi.fn(),
        subscribe: () => () => undefined,
      },
    });
    dictation.configureApiKey("openai");
    expect(set).toHaveBeenCalledExactlyOnceWith("main");
    expect(navigate).toHaveBeenCalledOnce();
    dictation.configureApiKey(undefined);
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});
