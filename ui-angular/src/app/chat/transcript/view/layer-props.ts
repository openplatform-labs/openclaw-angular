/**
 * `{ ...base, ...layer }` that keeps getters. A pane may give values that change with every
 * streamed word as getters over signals; copying them here would run the projection each time.
 */
export function layerProps<Base extends object, Layer extends object>(
  base: Base,
  layer: Layer,
): Omit<Base, keyof Layer> & Layer {
  const layered = Object.create(null, {
    ...Object.getOwnPropertyDescriptors(base),
    ...Object.getOwnPropertyDescriptors(layer),
  });
  return layered;
}
