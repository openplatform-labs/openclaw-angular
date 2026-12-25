const { createObjectURL } = URL;

/** Vitest cannot read a Blob of jsdom to make a real one. The tests need only some address. */
URL.createObjectURL = (content) => {
  try {
    return createObjectURL(content);
  } catch {
    return "blob:test";
  }
};
