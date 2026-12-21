globalThis.fetch = () => Promise.reject(new Error('no'));
globalThis.performance ??= { now: () => 0 };
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.addEventListener ??= () => {};
globalThis.document ??= { addEventListener() {}, hidden: false, createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {} }) }), body: { appendChild() {} }, documentElement: {} };
globalThis.location ??= { search: '', hash: '', pathname: '/' };
globalThis.navigator ??= { userAgent: '', maxTouchPoints: 0 };
globalThis.matchMedia ??= () => ({ matches: false });
