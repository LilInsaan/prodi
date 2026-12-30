// The page is one module, so its own functions are not on window. inner(names) finds them through the debug port and puts them on
// window.__in for a check: await inner(['It', 'Pe']); await ev(`__in.It().tasks.length`). Test copies only; again after every reload.
import { send } from './drive.mjs';
export async function inner(names) {
  const res = (r) => r.result && r.result.result ? r.result : r;
  await send('Debugger.enable'); // scopes are only listed while the debugger is on
  const seed = res(await send('Runtime.evaluate', { expression: 'window.prodiT' })).result;
  const props = res(await send('Runtime.getProperties', { objectId: seed.objectId, ownProperties: true }));
  const scopes = props.internalProperties.find((p) => p.name === '[[Scopes]]');
  const list = res(await send('Runtime.getProperties', { objectId: scopes.value.objectId, ownProperties: true })).result;
  const missing = new Set(names);
  for (const scope of list) {
    if (!scope.value || !scope.value.objectId || /^Global/.test(scope.value.description || '')) continue;
    const vars = res(await send('Runtime.getProperties', { objectId: scope.value.objectId, ownProperties: true })).result;
    for (const v of vars) {
      if (!missing.has(v.name) || !v.value || !v.value.objectId) continue;
      await send('Runtime.callFunctionOn', { objectId: v.value.objectId, functionDeclaration: `function () { (window.__in = window.__in || {})[${JSON.stringify(v.name)}] = this; }` });
      missing.delete(v.name);
    }
  }
  await send('Debugger.disable');
  return [...missing];
}
