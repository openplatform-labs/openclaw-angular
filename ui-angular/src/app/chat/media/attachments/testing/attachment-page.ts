import { TestBed } from "@angular/core/testing";
import type { AttachmentItem } from "@ui/pages/chat/components/chat-message-media.ts";
import { expect, vi } from "vitest";
import { stubManualIntersectionObserver } from "../../players/testing/player-page";

export { mountView, type Mounted } from "../../players/testing/player-page";
export { eventually } from "../../previews/testing/preview-page";

/** Test support only. */
export function required<T>(value: T, what: string): NonNullable<T> {
  if (value === null || value === undefined) {
    throw new Error(`Missing: ${what}`);
  }
  return value;
}

/** What waits to come near the viewport. `show` reports one, in the order of observation. */
export function stubViewport() {
  const observations: { element: Element; show(): void; hide(): void }[] = [];
  stubManualIntersectionObserver((element, notify) => {
    const report = (visible: boolean) => {
      notify(visible);
      TestBed.tick();
    };
    observations.push({ element, show: () => report(true), hide: () => report(false) });
  });
  return {
    observations,
    in: (container: Element) =>
      required(
        observations.filter(({ element }) => container.contains(element)).at(-1),
        "an observed element",
      ),
  };
}

/** Lets promises that follow each other end. */
export async function flush(turns = 16): Promise<void> {
  for (let turn = 0; turn < turns; turn += 1) {
    await Promise.resolve();
    TestBed.tick();
  }
}

export async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flush();
}

export function stubFetch(
  respond: (...args: Parameters<typeof fetch>) => Response | Promise<Response> = () =>
    Response.json({ available: false }),
) {
  const mock = vi.fn<typeof fetch>(async (...args) => respond(...args));
  vi.stubGlobal("fetch", mock);
  return mock;
}

export const mediaTicket = (ticket: string, ttlMs = 300_000) => ({
  available: true,
  mediaTicket: ticket,
  mediaTicketExpiresAt: new Date(Date.now() + ttlMs).toISOString(),
});
export const ticketResponse = (ticket = "ticket", ttlMs?: number) =>
  Response.json(mediaTicket(ticket, ttlMs));
export const imageResponse = () =>
  new Response("png", { headers: { "Content-Type": "image/png" } });
export const svgResponse = (body = '<svg xmlns="http://www.w3.org/2000/svg"></svg>') =>
  new Response(body, { headers: { "Content-Type": "image/svg+xml" } });

export const managedSource = (id: string = crypto.randomUUID()) =>
  `/api/chat/media/outgoing/agent%3Amain%3Amain/${id}/full`;

export function stubObjectUrls(
  create: (object: Blob | MediaSource) => string = () => `blob:${crypto.randomUUID()}`,
) {
  return {
    create: vi.spyOn(URL, "createObjectURL").mockImplementation(create),
    revoke: vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined),
  };
}

type File = AttachmentItem["attachment"];

export const file = (
  url: string,
  label: string,
  mimeType?: string,
  overrides: Partial<File> = {},
): AttachmentItem => ({
  type: "attachment",
  attachment: { kind: "document", label, mimeType, url, ...overrides },
});

/** Each has its own address, because the stores of the page keep what they found. */
export const localFile = (
  kind: File["kind"],
  label: string,
  overrides: Partial<File> = {},
): AttachmentItem =>
  file(`/tmp/openclaw/${crypto.randomUUID()}/${label}`, label, undefined, { kind, ...overrides });

export const button = (container: Element, selector: string) =>
  required(container.querySelector<HTMLButtonElement>(selector), selector);

export const named = (container: Element, name: string | RegExp) => {
  const found = [...container.querySelectorAll<HTMLElement>("button, a")].filter((element) => {
    const label = (element.getAttribute("aria-label") ?? element.textContent ?? "").trim();
    return typeof name === "string" ? label === name : name.test(label);
  });
  expect(found, String(name)).toHaveLength(1);
  return required(found[0], String(name));
};
