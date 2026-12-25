import { signal } from "@angular/core";
import type {
  SkillLibraryEntry,
  SkillLibraryFile,
  SkillsLibraryListResult,
  SkillsLibraryReadResult,
  SkillsLibraryReceipt,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationConfigCapability } from "@ui/app/config.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { createGatewayPage } from "../../../../core/adapters/gateway-page";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { createSkillLibrary } from "../library-state";

export function libraryList(patch: Partial<SkillsLibraryListResult> = {}): SkillsLibraryListResult {
  return {
    entries: [],
    profileId: "alice",
    multipleProfiles: true,
    defaultTarget: "personal",
    canManageWorkspace: false,
    defaultSelectionLimit: 64,
    ...patch,
  };
}

export function libraryEntry(patch: Partial<SkillLibraryEntry> = {}): SkillLibraryEntry {
  return {
    skillId: "12345678-1234-1234-1234-123456789abc",
    revision: "a".repeat(64),
    slug: "existing-skill",
    name: "existing-skill",
    description: "An existing skill with an image",
    ownerProfileId: "alice",
    authorProfileId: "alice",
    ownerLabel: "Alice",
    shared: false,
    enabled: true,
    removed: false,
    canEdit: true,
    createdAt: 1,
    updatedAt: 1,
    ...patch,
  };
}

export function librarySkill(files: SkillLibraryFile[] = []): SkillsLibraryReadResult {
  return {
    entry: libraryEntry(),
    content: "# Existing skill",
    files: [
      { path: "assets/image.png", content: "cGljdHVyZQ==", encoding: "base64", executable: false },
      ...files,
    ],
    revisions: [{ revision: "a".repeat(64), createdAt: 1 }],
  };
}

/** Bytes that are no text. */
export const binaryFile: SkillLibraryFile = {
  path: "assets/data.bin",
  content: "iVBORw0KGgo=",
  encoding: "base64",
};

export function savedReceipt(
  read: SkillsLibraryReadResult,
  patch: Partial<SkillLibraryEntry> = {},
): SkillsLibraryReceipt {
  return {
    entry: { ...read.entry, revision: "b".repeat(64), updatedAt: 2, ...patch },
    state: "published",
    target: "personal",
    sessionActivation: "new-sessions",
    nextAction: "Use in a new session.",
  };
}

type Request = (method: string, params?: unknown) => Promise<unknown>;

/** Test support only. A library on a connection whose answers the test gives one by one. */
export function mountLibrary(options: { list?: SkillsLibraryListResult | null } = {}) {
  const request = vi.fn<Request>(async (method) => {
    throw new Error(`Unexpected method: ${method}`);
  });
  const connection = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: the library only requests.
      client: { request } as unknown as GatewayBrowserClient,
      phase: "connected",
      hello: gatewayHelloForMethods(["skills.library.save"]),
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  const uploadsEnabled = signal(true);
  const config = {
    get current() {
      return { uploadsEnabled: uploadsEnabled() };
    },
    // SAFETY: the library reads no other setting.
  } as unknown as ApplicationConfigCapability;
  const library = createRoot((dispose) => {
    onTestFinished(dispose);
    const page = createGatewayPage({ gateway: () => connection.gateway });
    return createSkillLibrary(
      {
        get snapshot() {
          return page.snapshot();
        },
        capture: page.capture,
        isCurrent: page.isCurrent,
      },
      () => config,
    );
  });
  flush();
  library.edit((state) => {
    state.list = options.list === undefined ? libraryList() : options.list;
    state.view = "mine";
  });
  const phase = (next: "connected" | "reconnecting") => {
    connection.publish({ ...connection.gateway.snapshot, phase: next });
    flush();
  };
  return {
    library,
    request,
    uploadsEnabled,
    phase,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    /** Another connection: the page drops what the last one showed. */
    reconnect(): void {
      phase("reconnecting");
      library.reset();
      phase("connected");
    },
    /** The next request waits until the test answers it. */
    next<T>() {
      const answer = Promise.withResolvers<T>();
      request.mockReturnValueOnce(answer.promise);
      return answer;
    },
  };
}

export type MountedLibrary = ReturnType<typeof mountLibrary>;

/** With a skill open in the editor. */
export async function openLibrarySkill(files: SkillLibraryFile[] = []) {
  const mounted = mountLibrary();
  const read = librarySkill(files);
  mounted.request.mockResolvedValueOnce(read);
  await mounted.library.open(read.entry.skillId);
  const { draft } = mounted.library.state;
  if (!draft) {
    throw new Error("The skill is not open.");
  }
  return { ...mounted, read, draft };
}

export function fileWithReader(name: string, read: () => Promise<ArrayBuffer>): File {
  const file = new File(["skill"], name);
  Object.defineProperty(file, "arrayBuffer", { value: read });
  return file;
}
