import { ErrorCodes, isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import { registerMemoryImportEnglish } from "@ui/i18n/locales/en-memory-import.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";

registerEnglishCatalog(registerMemoryImportEnglish);

export type MemoryWrite = "import" | "apply" | "rollback";

function failureTexts(operation: MemoryWrite, error: unknown, earlierBatch: boolean) {
  const code = isGatewayProtocolResponseError(error) ? error.gatewayCode : null;
  if (code === ErrorCodes.FORBIDDEN) {
    if (earlierBatch) {
      return ["backfillStopped", "backfillPartialAccess"] as const;
    }
    return [
      operation === "rollback" ? "rollbackForbidden" : "importForbidden",
      "checkAccess",
    ] as const;
  }
  if (code === ErrorCodes.INVALID_REQUEST) {
    if (earlierBatch) {
      return ["backfillStopped", "backfillPartialReview"] as const;
    }
    return (
      {
        import: ["importRejected", "reviewImportPlan"],
        apply: ["backfillRejected", "reviewBackfillRange"],
        rollback: ["rollbackRejected", "reviewRollbackAgent"],
      } as const
    )[operation];
  }
  return (
    {
      import: ["importUnconfirmed", "checkImportDestination"],
      apply: ["backfillUnconfirmed", "checkImportedMemory"],
      rollback: ["rollbackUnconfirmed", "checkImportedMemory"],
    } as const
  )[operation];
}

function showWriteToast(message: string, description: string): void {
  showToast({
    severity: "error",
    message: t(`memoryImport.actionToast.${message}`),
    description: t(`memoryImport.actionToast.${description}`),
  });
}

/** Says what may have happened to the memory files. `earlierBatch`: some of them were written. */
export function showMemoryWriteError(
  operation: MemoryWrite,
  error: unknown,
  earlierBatch = false,
): void {
  const [message, description] = failureTexts(operation, error, earlierBatch);
  showWriteToast(message, description);
}

/** The gateway answered, but its position did not move or end as it should. */
export function showBackfillCursorError(candidates: number): void {
  showWriteToast(
    candidates > 0 ? "backfillStalled" : "backfillCompletionUnverified",
    "checkImportedMemory",
  );
}
