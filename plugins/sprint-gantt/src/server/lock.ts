// Serializes read-modify-write on one storage key inside this API process.
// Kaneo's plugin storage has no compare-and-set, so with several API
// instances two writes can still interleave; one instance is the norm.
const tails = new Map<string, Promise<unknown>>();

export function withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = tails.get(key) ?? Promise.resolve();
  const result = previous.then(run, run);
  const tail = result.catch(() => undefined);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return result;
}
