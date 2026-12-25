import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { expect, it } from "vitest";
import { renderComposer, prepareJsdomForComposer } from "../testing/composer-page";

prepareJsdomForComposer();
registerEnglishCatalog(registerChatComposerEnglish);

it("names who is answered, cuts the text and gives the reply up", async () => {
  let cleared = 0;
  const page = await renderComposer({
    reply: { messageId: "m", text: "x".repeat(130), senderLabel: "Grace" },
    props: { onClearReply: () => (cleared += 1) },
  });
  expect(page.text(page.query(".chat-reply-attribution__name"))).toBe("Grace");
  expect(page.text(page.query(".chat-reply-preview__text"))).toBe(`${"x".repeat(120)}...`);
  await page.click(page.button(t("chat.composer.cancelReply")));
  expect(cleared).toBe(1);
});

it("shows the picture of the agent when its message is in the conversation", async () => {
  const page = await renderComposer({
    reply: { messageId: "m", text: "Hello", senderLabel: "Molty", sourceMessageId: "entry" },
  });
  const agent = () => page.query(".chat-reply-attribution__person openclaw-agent-identity-avatar");
  expect(agent()).toBeNull();
  const answer = { role: "assistant", content: "Hello", timestamp: 1 };
  await page.patch({ messages: [{ ...answer, __openclaw: { id: "entry", seq: 1 } }] });
  expect(agent()).not.toBeNull();
  expect(page.text(page.query(".chat-reply-attribution__name"))).toBe("Molty");
});
