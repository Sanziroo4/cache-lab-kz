// Жұмысшы ағын тек өзі бөлген массивтерді оқиды.
const sizes = [4, 16, 64, 256, 1024, 4096, 16384, 65536];
const readsPerBatch = 524288;
const wordsPerLine = 16;

function buildCycle(kib) {
  const links = new Uint32Array(kib * 256);
  const order = new Uint32Array(links.length / wordsPerLine);
  for (let i = 0; i < order.length; i++) {
    order[i] = i * wordsPerLine;
  }
  for (let i = order.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    const value = order[i];
    order[i] = order[swap];
    order[swap] = value;
  }
  for (let i = 0; i < order.length; i++) {
    links[order[i]] = order[(i + 1) % order.length];
  }
  return links;
}

function traverse(links, index, steps) {
  for (let step = 0; step < steps; step++) {
    index = links[index];
  }
  return index;
}

function measure(kib, count) {
  const links = buildCycle(kib);
  let position = traverse(links, 0, readsPerBatch);
  const samples = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    position = traverse(links, position, readsPerBatch);
    const elapsed = performance.now() - start;
    samples.push(elapsed * 1e6 / readsPerBatch);
  }
  return { kib, samples, position };
}

self.onmessage = () => {
  try {
    const rows = [];
    for (const [index, kib] of sizes.entries()) {
      const count = index === 0 || index === sizes.length - 1 ? 24 : 9;
      rows.push(measure(kib, count));
      self.postMessage({ type: "progress", done: index + 1, total: sizes.length, kib });
    }
    self.postMessage({ type: "result", rows });
  } catch {
    self.postMessage({ type: "error" });
  }
};
