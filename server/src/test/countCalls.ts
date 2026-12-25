/** Counts the calls to every method of these repositories, i.e. the queries a request makes. */
export function countCalls(repositories: object[]) {
  let count = 0;
  for (const repository of repositories) {
    const methods = repository as Record<string, (...args: unknown[]) => unknown>;
    for (const [name, method] of Object.entries(methods)) {
      methods[name] = (...args) => {
        count += 1;
        return method(...args);
      };
    }
  }
  return { reset: () => (count = 0), total: () => count };
}
