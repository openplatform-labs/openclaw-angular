import { lazyModule } from "./lazy-module";

it("loads once and answers without a wait afterwards", async () => {
  const load = vi.fn(async () => ({ value: 1 }));
  const module = lazyModule(load);
  expect(module.peek()).toBeUndefined();
  const [first, second] = await Promise.all([module(), module()]);
  expect(first).toBe(second);
  expect(module.peek()).toBe(first);
  expect(await module()).toBe(first);
  expect(load).toHaveBeenCalledOnce();
});

it("tries again after a failure", async () => {
  const load = vi.fn(async () => ({ value: 1 }));
  load.mockRejectedValueOnce(new Error("offline"));
  const module = lazyModule(load);
  await expect(module()).rejects.toThrow("offline");
  expect(module.peek()).toBeUndefined();
  await expect(module()).resolves.toEqual({ value: 1 });
});
