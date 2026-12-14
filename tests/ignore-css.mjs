// Node's server-render tests exercise markup; Next compiles the real CSS in build/browser checks.
export async function load(url, context, nextLoad) {
  if (url.endsWith('.css')) return { format: 'module', source: 'export {};', shortCircuit: true };
  return nextLoad(url, context);
}
