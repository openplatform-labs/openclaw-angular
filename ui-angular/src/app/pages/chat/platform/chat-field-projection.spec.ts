import { computed, effect } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it } from "vitest";
import { projectChatFields } from "./chat-field-projection";

function observe<T>(read: () => T) {
  const values: T[] = [];
  const ref = TestBed.runInInjectionContext(() => effect(() => void values.push(read())));
  return { values, dispose: () => ref.destroy() };
}

it("publishes fields independently while owner reads stay synchronous", () => {
  const owner = { loading: false, messages: ["first"], unrelated: 0 };
  expect(projectChatFields(owner, ["loading", "messages"])).toBe(owner);
  const messages = observe(() => owner.messages);
  const loading = observe(() => owner.loading);
  TestBed.tick();

  const next = ["first", "second"];
  owner.messages = next;
  expect(owner.messages).toBe(next);
  expect(messages.values).toEqual([["first"]]);
  TestBed.tick();
  expect(messages.values).toEqual([["first"], ["first", "second"]]);
  expect(messages.values[1]).toBe(next);
  expect(loading.values).toEqual([false]);

  owner.messages = next;
  owner.unrelated += 1;
  TestBed.tick();
  expect(messages.values).toHaveLength(2);

  owner.loading = true;
  TestBed.tick();
  expect(loading.values).toEqual([false, true]);
  expect(messages.values).toHaveLength(2);
});

it("keeps callback values and existing accessors when selecting all fields", () => {
  const callback = () => "initial";
  let owned = "first";
  const owner = projectChatFields({
    callback,
    get owned() {
      return owned;
    },
    set owned(value: string) {
      owned = value;
    },
  });
  expect(owner.callback).toBe(callback);
  owner.owned = "second";
  expect(owned).toBe("second");
  const replacement = () => "replacement";
  owner.callback = replacement;
  expect(owner.callback).toBe(replacement);
});

it("starts a reader from the current value after earlier writes and readers", () => {
  const owner = projectChatFields({ value: "initial" });
  owner.value = "before render";
  const first = observe(() => owner.value);
  TestBed.tick();
  first.dispose();
  owner.value = "between readers";
  const second = observe(() => owner.value);
  TestBed.tick();
  owner.value = "updated";
  TestBed.tick();
  expect(first.values).toEqual(["before render"]);
  expect(second.values).toEqual(["between readers", "updated"]);
});

it("invalidates a computed immediately", () => {
  const owner = projectChatFields({ count: 1 });
  const doubled = computed(() => owner.count * 2);
  expect(doubled()).toBe(2);
  owner.count = 4;
  expect(doubled()).toBe(8);
});
