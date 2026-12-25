import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { focused, point, press, renderPage, wait } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { SkillFileHovercard, type SkillFileOpening } from "./skill-file-hovercard";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

const file = {
  path: "/skills/release-notes/SKILL.md",
  name: "release-notes",
  content: "---\nname: release-notes\n---\n# Release notes\n",
};

type Request = (
  method: string,
  params: unknown,
  options: { signal: AbortSignal },
) => Promise<typeof file>;
const request = vi.fn<Request>();
const client = { request } as unknown as GatewayBrowserClient;

@Component({
  imports: [SkillFileHovercard],
  template: `
    <div
      [appSkillFileHovercard]="{ client: client(), agentId: agent(), sessionKey: 'main' }"
      (skillFileOpened)="opened.push($event)"
      (click)="reached.push('click')"
    >
      @if (linked()) {
        <a
          id="skill"
          href="#skill"
          data-file-path="/skills/release-notes/SKILL.md"
          data-file-line="3"
          >skill</a
        >
      }
      <a id="other" href="#other" data-file-path="README.md">other</a>
    </div>
    <button type="button" id="outside">outside</button>
  `,
})
class Host {
  readonly client = signal<GatewayBrowserClient | null>(client);
  readonly agent = signal("main");
  readonly linked = signal(true);
  readonly opened: SkillFileOpening[] = [];
  readonly reached: string[] = [];
}

const card = () => document.querySelector<HTMLElement>(".skill-file-hovercard");
const source = () => document.querySelector<HTMLElement>(".skill-file-hovercard__source");
const button = (name: string) =>
  card()!.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;
const loaded = () => vi.waitFor(() => expect(source()).not.toBeNull());

beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async () => file);
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

it("reads the file on intent and shows it as text", async () => {
  const { get } = await renderPage(Host);
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce({ ...file, content: "<img src=x onerror=alert(1)>" });
  get("#skill").focus();
  await loaded();
  expect(request.mock.calls[0]!.slice(0, 2)).toEqual([
    "skills.files.get",
    { agentId: "main", path: file.path },
  ]);
  expect(source()!.textContent).toContain("<img src=x");
  expect(source()!.querySelector("img")).toBeNull();
  expect(card()!.getAttribute("aria-label")).toBe("Skill file preview");
  press("Escape");
  expect(card()).toBeNull();
  get("#outside").focus();
  get("#skill").focus();
  await loaded();
  expect(request).toHaveBeenCalledTimes(2);
  expect(source()!.textContent).toContain("# Release notes");
});

it("numbers the lines and says how many of them it shows", async () => {
  request.mockResolvedValueOnce({ ...file, content: "line\r\n".repeat(615) });
  const { get } = await renderPage(Host);
  get("#skill").focus();
  await loaded();
  const numbers = card()!.querySelectorAll(".skill-file-hovercard__number");
  expect(numbers).toHaveLength(400);
  expect(numbers[399]!.textContent).toBe("400");
  const footer = card()!.querySelector(".skill-file-hovercard__footer")!;
  expect(footer.textContent).toContain(file.path);
  expect(footer.textContent).toMatch(/400.*615/u);
});

it("waits under the mouse, and closes when the mouse leaves", async () => {
  const { get } = await renderPage(Host);
  point(get("#skill"), "pointerover", { pointerType: "touch" });
  await wait(300);
  expect(card()).toBeNull();
  point(get("#skill"), "pointerover");
  await wait(100);
  expect(card()).toBeNull();
  await vi.waitFor(() => expect(card()).not.toBeNull());
  point(get("#skill"), "pointerout", { relatedTarget: document.body });
  await vi.waitFor(() => expect(card()).toBeNull());
});

it("stays open after a click, which goes nowhere else", async () => {
  const { host, get } = await renderPage(Host);
  get("#skill").click();
  await loaded();
  expect(host.reached).toEqual([]);
  point(get("#skill"), "pointerout", { relatedTarget: document.body });
  await wait(400);
  expect(card()).not.toBeNull();
  point(get("#outside"), "pointerdown");
  expect(card()).toBeNull();
});

it("drops what it is reading when the agent changes or the link goes", async () => {
  const { host, get, settle } = await renderPage(Host);
  let answer = (_file: typeof file): void => undefined;
  request.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
  get("#skill").focus();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  const { signal: aborting } = request.mock.calls[0]![2];
  host.agent.set("other");
  await settle();
  expect(aborting.aborted).toBe(true);
  answer(file);
  await settle();
  expect(card()).toBeNull();
  get("#outside").focus();
  get("#skill").focus();
  await loaded();
  host.linked.set(false);
  await vi.waitFor(() => expect(card()).toBeNull());
});

it("leaves other files alone, and all of them without a connection", async () => {
  const { host, get, settle } = await renderPage(Host);
  get("#other").focus();
  get("#other").click();
  await settle();
  expect(host.reached).toEqual(["click"]);
  host.client.set(null);
  await settle();
  get("#skill").focus();
  get("#skill").click();
  await settle();
  expect(host.reached).toEqual(["click", "click"]);
  expect(request).not.toHaveBeenCalled();
  expect(card()).toBeNull();
});

it("can try again after a failure, without losing the focus", async () => {
  const { get } = await renderPage(Host);
  request.mockRejectedValueOnce(new Error("not installed"));
  get("#skill").click();
  await vi.waitFor(() => expect(card()?.textContent).toContain("Couldn’t load the skill preview"));
  const retry = card()!.querySelector<HTMLElement>("cds-button")!;
  expect(retry.textContent).toContain("Retry");
  retry.click();
  expect(focused()).toBe(button("Close"));
  await loaded();
  expect(request).toHaveBeenCalledTimes(2);
});

it("hands over the full file with the line of the link", async () => {
  const { host, get } = await renderPage(Host);
  get("#skill").click();
  await loaded();
  button("Open full file").click();
  expect(host.opened).toEqual([{ file, line: 3 }]);
  expect(card()).toBeNull();
});

it("returns the focus to the link when it is closed", async () => {
  const { get, settle } = await renderPage(Host);
  get("#skill").click();
  await loaded();
  button("Close").focus();
  button("Close").click();
  await settle();
  expect(card()).toBeNull();
  expect(focused()?.id).toBe("skill");
});
