/** Ro'yxatni bir vaqtda ko'pi bilan `size` tadan bajaradi. `stop` true bersa, yangisi boshlanmaydi. */
export async function eachLimit<T>(items: readonly T[], size: number, fn: (item: T) => Promise<void>, stop: () => boolean = () => false): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stop()) await fn(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}
