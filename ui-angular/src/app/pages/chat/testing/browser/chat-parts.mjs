// Parts of other folders on the running chat page: a diagram, the preview and the reader of a link,
// the file editor, the public link with its QR code, dictation and Talk. Links open the reader of
// the shell, so this needs the build with all pages:
//   node mock/screens.mjs all <output folder> --path /chat/main/project-grouping \
//     --script src/app/pages/chat/testing/browser/chat-parts.mjs
// CHAT_CHECKS=file,talk runs only the checks with these words.
import assert from "node:assert/strict";
import {
  installMedia,
  OFFER_URL,
  openMedia,
  scriptVoice,
} from "../../../../chat/voice/testing/browser/support.mjs";
import { LATE_RESIZE, message, runChecks, SESSION, START, until } from "./support.mjs";

const PULL_REQUEST = "https://github.com/openclaw/openclaw/pull/7";
const LINK_READER = {
  pluginId: "github",
  id: "github",
  label: "GitHub",
  icon: "github",
  linkReader: {
    hosts: ["github.com"],
    pathPattern: "^/[^/]+/[^/]+/(?:issues|pull)/[0-9]+/?$",
    detailMethod: "github.detail",
    previewMethod: "github.preview",
  },
};
const METHODS = [
  "github.detail",
  "github.preview",
  "session.members.listEvidence",
  "session.publicShare.set",
  "session.visibility.set",
  "sessions.files.set",
];

/** A gateway with a plugin that reads links, where this session belongs to the user. */
async function extendGateway(page) {
  const own = (value) => {
    if (Array.isArray(value)) value.forEach(own);
    else if (value && typeof value === "object") {
      if (value.key === SESSION && "kind" in value) {
        value.sessionId ??= `session:${SESSION}`;
        value.sharingRole = "owner";
        value.visibility ??= "shared";
      }
      Object.values(value).forEach(own);
    }
  };
  await page.routeWebSocket(/.*/u, (client) => {
    const server = client.connectToServer();
    client.onMessage((data) => server.send(data));
    server.onMessage((data) => {
      if (typeof data !== "string") {
        client.send(data);
        return;
      }
      const frame = JSON.parse(data);
      const methods = frame.payload?.features?.methods;
      if (methods) {
        methods.push(...METHODS.filter((method) => !methods.includes(method)));
        frame.payload.controlUiLinkReaders = [LINK_READER];
      }
      own(frame.payload);
      client.send(JSON.stringify(frame));
    });
  });
}

const ask = message(1, "user", "Please help");
const reply = (text) => [ask, message(2, "assistant", text)];

const checks = {
  async "shows a diagram"({ openChat, shot }) {
    const { pane } = await openChat(
      reply("```mermaid\ngraph LR\n  A[Draft] --> B[Review]\n  B --> C[Release]\n```"),
    );
    const diagram = pane.locator(".markdown-mermaid img");
    await diagram.waitFor();
    const [box] = await until(
      "the size of the diagram",
      async () => [await diagram.boundingBox()],
      ([size]) => size?.height > 40,
    );
    assert.ok(box.width > 150, JSON.stringify(box));
    await pane.getByRole("button", { name: "Diagram options" }).waitFor();
    await shot("diagram");
  },

  async "shows the preview of a link, and reads the link in the side panel"(tools) {
    const { page, openChat, gateway, shot, phone } = tools;
    const item = {
      url: PULL_REQUEST,
      title: "Keep link previews reachable",
      subtitle: "openclaw/openclaw #7",
      badge: { label: "Open", tone: "positive" },
      author: "octocat",
      metadata: [],
    };
    const { pane } = await openChat(reply(`See ${PULL_REQUEST}.`));
    gateway.answer("github.preview", { result: item });
    gateway.answer("github.detail", {
      result: { ...item, body: "The card **closes** too early." },
    });
    const link = pane.locator(`a[href="${PULL_REQUEST}"]`);
    if (!phone) {
      await link.hover();
      const card = page.locator(".link-reader-hovercard");
      await card.getByText(item.title).waitFor();
      await shot("link-preview");
      await page.mouse.move(2, 2);
      await card.waitFor({ state: "detached" });
    }
    await link.click();
    await page.getByRole("heading", { name: item.title }).waitFor();
    await page.getByText("The card closes too early.").waitFor();
    assert.equal(page.context().pages().length, 1, "the link stays on the page");
    await shot("link-reader");
  },

  async "opens a file, edits it and saves it against the version that was read"(tools) {
    const { page, openChat, gateway, shot, phone } = tools;
    let content = "export const milk = 1;\n";
    let hash = "a".repeat(64);
    const file = { path: "Notes.ts", name: "Notes.ts", kind: "modified" };
    const target = { sessionKey: SESSION, root: "/workspace" };
    const read = () => ({
      result: {
        ...target,
        file: {
          ...file,
          missing: false,
          size: content.length,
          updatedAtMs: START,
          previewKind: "text",
          contentEncoding: "utf8",
          hash,
          content,
        },
      },
    });
    const { pane, sent } = await openChat(reply("I changed `Notes.ts`."));
    gateway.answer("sessions.files.get", read);
    gateway.answer("sessions.files.set", (params) => {
      content = params.content;
      hash = "b".repeat(64);
      return read();
    });
    await pane.locator(".chat-bubble").getByText("Notes.ts").click();
    const editor = page.locator(".cm-content");
    await editor.getByText("export const milk = 1;").waitFor();
    await shot("file");
    const edit = page.getByRole("button", { name: "Edit file" });
    if (!phone || !(await edit.count())) {
      await page.getByRole("button", { name: "More file actions" }).click();
      await page.getByRole("menuitem", { name: "Edit file" }).click();
    } else {
      await edit.click();
    }
    await until(
      "an editor that takes text",
      () => editor.getAttribute("contenteditable"),
      (value) => value === "true",
    );
    await editor.click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type("export const eggs = 2;");
    await shot("file-edited");
    const save = page.getByRole("button", { name: "Save", exact: true });
    await save.click();
    const [request] = await until(
      "the request",
      () => sent("sessions.files.set"),
      (list) => list.length === 1,
    );
    assert.equal(request.params.content, "export const milk = 1;\nexport const eggs = 2;");
    assert.equal(request.params.expectedHash, "a".repeat(64));
    await until(
      "nothing left to save",
      async () => !(await save.count()) || (await save.isDisabled()),
    );
  },

  async "publishes the session, and shows the link as a QR code"(tools) {
    const { page, openChat, gateway, shot, phone, width, mode } = tools;
    const { pane, sent } = await openChat(reply("Here it is."));
    let publicShare;
    const owner = { id: "profile-owner", type: "profile", label: "Riley" };
    const shared = () => (publicShare ? { publicShare } : {});
    gateway.answer("session.members.listEvidence", () => ({
      result: {
        sessionKey: SESSION,
        ...shared(),
        owner,
        members: [],
        identities: [owner],
        role: "owner",
        allowedVisibilities: ["shared"],
      },
    }));
    gateway.answer("session.publicShare.set", ({ enabled }) => {
      publicShare = enabled ? { token: "v1.synthetic-token", createdAt: START } : undefined;
      return { result: { ok: true, sessionKey: SESSION, ...shared() } };
    });
    if (phone) {
      await pane.getByRole("button", { name: /^Actions for/u }).click();
      await page.getByRole("menuitem", { name: "Sharing options" }).click();
    } else {
      await pane.getByRole("button", { name: "Session sharing" }).click();
    }
    // On a phone the switch is drawn beside its hidden button. In the menu the whole row is one.
    await page
      .locator(phone ? ".chat-mobile-host app-switch" : ".chat-pane__sharing-public-toggle")
      .click();
    const confirm = page.getByRole("button", { name: "Make public" });
    await confirm.waitFor();
    assert.equal(sent("session.publicShare.set").length, 0, "nothing is public before the answer");
    await confirm.click();
    if (!phone) {
      // The question took the focus out of the menu, which closed it.
      const trigger = pane.getByRole("button", { name: "Session sharing" });
      await trigger.getByText("Public").waitFor();
      await trigger.click();
    }
    const code = page.locator("app-chat-session-public-qr :is(img, svg)").first();
    await code.waitFor();
    const [request] = sent("session.publicShare.set");
    assert.equal(request.params.enabled, true);
    assert.equal(request.params.expectedSessionId, `session:${SESSION}`);
    await page.waitForTimeout(400);
    await shot("public-link");
    // For a reader of QR codes, which the page does not have.
    if (process.env.CHAT_CODE) {
      await code.screenshot({ path: `${process.env.CHAT_CODE}-${width}-${mode}.png` });
    }
  },

  async "writes what is dictated into the message"({ page, openChat, gateway, shot }) {
    const { pane, field } = await openChat();
    scriptVoice(gateway);
    await pane.getByRole("button", { name: "Dictation", exact: true }).click();
    const stop = page.getByRole("button", { name: "Stop and keep text" });
    await stop.waitFor();
    await until(
      "the words",
      () => field.inputValue(),
      (text) => text.includes("release"),
    );
    await shot("dictation");
    await stop.click();
    await until(
      "the end of the dictation",
      () => stop.count(),
      (count) => count === 0,
    );
    assert.equal(await field.inputValue(), "Please write the release notes.");
    assert.deepEqual(await openMedia(page), { tracks: 0, contexts: 0, peers: 0, sounds: 0 });
    await field.fill("");
  },

  async "talks, and lets go of the microphone afterwards"({ page, openChat, gateway, shot }) {
    const { pane } = await openChat();
    scriptVoice(gateway);
    const talk = pane.getByRole("button", { name: "Tap to talk" });
    await talk.click();
    await page.locator('openclaw-microphone-activity[data-status="listening"]').waitFor();
    assert.equal((await openMedia(page)).tracks, 1);
    await shot("talk");
    await page.getByRole("button", { name: "Stop voice input" }).click();
    await talk.waitFor();
    assert.equal((await openMedia(page)).tracks, 0);
  },
};

export default async function chatParts(tools) {
  const { page, expectProblems } = tools;
  // The mock has no icon for the project. The source reads sound with a ScriptProcessorNode, which
  // Chromium calls deprecated. Mermaid measures with a corner radius that Chromium does not know.
  expectProblems(/workspace-icon|ScriptProcessorNode is deprecated|attribute ry/u);
  expectProblems(LATE_RESIZE);
  await page.addInitScript(installMedia, OFFER_URL);
  await extendGateway(page);
  await runChecks(checks, tools);
}
