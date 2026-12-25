import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import type { RequestHandler } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { MCP_APP_VIEW } from "../../../../shared/mcp-app";
import { createMcpAppContext } from "../../../../shared/mcp-app/testing/mcp-app-context";
import { renderView } from "../../testing/view-page";
import { createQuestionResource, type QuestionResourceRequest } from "../panel/question-resource";
import { ChatQuestionResource } from "./chat-question-resource";
import { QUESTION_RESOURCE_VIEW } from "./question-resource-preview";

// Port of what ui/src/pages/chat/components/chat-question-resource.test.tsx sees of the preview,
// with the original owner of the view and the MCP packages.
it("opens the preview of a resource as an MCP app of the session", async () => {
  const request = vi.fn<RequestHandler>(async (method) => {
    if (method === "mcp.app.formResource") {
      return { preview: { viewId: "preview-view" } };
    }
    throw new Error("Preview unavailable");
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: createMcpAppContext(request).context },
      { provide: QUESTION_RESOURCE_VIEW, useExisting: MCP_APP_VIEW },
    ],
  });
  const resource = TestBed.runInInjectionContext(() =>
    createQuestionResource({
      request: signal<QuestionResourceRequest>({
        question: {
          questionId: "part",
          header: "Part",
          question: "Choose a part",
          options: [
            {
              label: "Bracket",
              preview: { type: "resource_link", name: "Bracket", uri: "parts://bracket" },
            },
          ],
          resource: { viewId: "form-view", selection: "explicit" },
        },
        requestId: "question-request",
        sessionKey: "agent:main:preview-session",
        agentId: "main",
        selected: new Set<string>(),
        disabled: false,
        onSelection: () => undefined,
      }),
    }),
  );
  const page = await renderView(ChatQuestionResource, { resource, view: resource.view() });
  await page.click(page.button("Preview resource: Bracket"));
  await page.set({ view: resource.view() });
  await vi.waitFor(
    async () => {
      await page.settle();
      expect(page.query("mcp-app-view .error")?.textContent).toContain("Preview unavailable");
    },
    { timeout: 10_000 },
  );
  expect(request).toHaveBeenCalledWith(
    "mcp.app.view",
    { sessionKey: "agent:main:preview-session", viewId: "preview-view" },
    { signal: expect.any(AbortSignal) },
  );
}, 20_000);
