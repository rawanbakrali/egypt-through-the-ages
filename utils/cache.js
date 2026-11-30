// Tiny in-memory cache. Per serverless instance, so keep TTLs short.
const store = new Map();

async function getOrSet(key, ttlMs, loader) {
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = await loader();
    store.set(key, { value, expires: Date.now() + ttlMs });
    return value;
}

function clear(prefix = '') {
    for (const key of store.keys()) if (key.startsWith(prefix)) store.delete(key);
}

module.exports = { getOrSet, clear };