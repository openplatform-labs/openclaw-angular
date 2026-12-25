import { expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  createPublicationOwner,
  interrupted,
  options,
} from "../../questions-approvals/delivery/testing/publication-owner";
import { ChatBranchActions } from "./chat-branch-actions";
import { mountPart } from "./testing/mount";

prepareJsdomForPopovers();

const branch = {
  owner: "team",
  repo: "demo",
  branch: "feature/one",
  createUrl: "https://example.test/team/demo/compare/feature/one",
} as const;

const mount = (inputs: Record<string, unknown>) =>
  mountPart(ChatBranchActions, {
    branchName: "feature/one",
    status: "ready",
    presented: true,
    ...inputs,
  });
const ACTIONS = ".chat-pr__actions-trigger";

it("links to the form of the forge when the gateway cannot create it", async () => {
  const view = await mount({ branch });
  const link = view.need<HTMLAnchorElement>("a.chat-pr__create");
  expect(link.href).toBe(branch.createUrl);
  expect(link.rel).toBe("noopener noreferrer");
  expect(view.query(ACTIONS)).toBeNull();
});

it("hides the branch from the menu", async () => {
  const dismiss = vi.fn();
  const view = await mount({ branch, dismiss });
  view.need(ACTIONS).click();
  await view.settle();
  const hide = [...view.root.querySelectorAll<HTMLButtonElement>(".chat-pr-menu__group button")];
  expect(hide).toHaveLength(1);
  hide[0]?.click();
  await view.settle();
  expect(dismiss).toHaveBeenCalledExactlyOnceWith(branch);
  expect(view.need(ACTIONS).getAttribute("aria-expanded")).toBe("false");
  await view.update({ presented: false });
  expect(view.need<HTMLButtonElement>(ACTIONS).disabled).toBe(true);
});

it("offers the accounts, the own one first", async () => {
  const publication = await createPublicationOwner(options);
  const view = await mount({ branch, publication: publication.view() });
  view.need(ACTIONS).click();
  await view.settle();
  const rows = [...view.root.querySelectorAll<HTMLElement>("[data-value]")].map(
    (row) => row.dataset["value"],
  );
  expect(rows).toEqual(["personal", "shared"]);
  expect(view.root.textContent).toContain("alice-tools");
});

it("opens the details when the next step needs a look at them", async () => {
  const publication = await createPublicationOwner({
    ...options,
    pendingPersonal: interrupted,
  });
  const view = await mount({ branch, publication: publication.view() });
  const create = view.need<HTMLButtonElement>("button.chat-pr__create");
  expect(create.getAttribute("aria-haspopup")).toBe("menu");
  create.click();
  await view.settle();
  expect(create.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById(create.getAttribute("aria-controls") ?? "")).not.toBeNull();
  expect(view.query(".chat-pr-branch-menu__publication")).not.toBeNull();
});
