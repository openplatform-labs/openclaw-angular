import type { Signal, WritableSignal } from "@angular/core";
import type { SessionDiffFile, SessionsDiffResult } from "@openclaw/gateway-protocol";
import type { ParsedFilePatch } from "@ui/lib/chat/session-diff.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import type {
  SessionDiffOwner,
  SessionDiffProps,
  SessionDiffScope,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";

export type { SessionDiffOwner, SessionDiffProps, SessionDiffScope };

/** The properties of the review as the inputs of a component have them. */
export type SessionDiffInputs = {
  readonly [Name in keyof SessionDiffProps]-?: Signal<SessionDiffProps[Name]>;
};

/** The lines of one file. It stays the same object while the changes of the file are the same. */
export type SessionDiffSource = {
  readonly parsed: ParsedFilePatch | null;
  /** Those of the patch, and those that the reader brought in from the file. */
  readonly lines: WritableSignal<readonly DiffLine[]>;
  /** On the desktop a gap stays above the lines that it brought in, so that it can close again. */
  readonly expandedGaps: WritableSignal<ReadonlyMap<DiffLine, ReadonlySet<DiffLine>>>;
  /** False once the text of the file did not match its changes. */
  readonly hasFileText: WritableSignal<boolean>;
};

export type SessionDiffEntry = {
  readonly file: SessionDiffFile;
  readonly source: SessionDiffSource;
};

export type SessionDiffValue = {
  readonly owner: SessionDiffOwner | null;
  readonly scope: SessionDiffScope;
  readonly result: SessionsDiffResult;
  readonly views: readonly SessionDiffEntry[];
};

export type SessionDiffSyncData = {
  readonly command: string;
  readonly root: string;
  readonly branch: string;
};

export const isSameDiffScope = (left: SessionDiffScope, right: SessionDiffScope): boolean =>
  JSON.stringify(left) === JSON.stringify(right);
