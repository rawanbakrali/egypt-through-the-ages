function publicPrefix() {
    const base = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    return `${base}/storage/v1/object/public/${process.env.SUPABASE_BUCKET}/`;
}

// Strict: only OUR storage or local /assets (used for untrusted users' photos)
function isAllowedImageUrl(url) {
    if (typeof url !== 'string' || url.length > 500 || url.includes('..')) return false;
    if (/^\/assets\/[A-Za-z0-9_./-]+$/.test(url)) return true;
    const prefix = publicPrefix();
    return url.startsWith(prefix) && /^[A-Za-z0-9_./-]+$/.test(url.slice(prefix.length));
}

// Looser: any https URL or local /assets (used for ADMIN input, so old/migrated URLs still save)
function isHttpOrAssetUrl(url) {
    if (typeof url !== 'string' || url.length > 500 || /[\s"'<>\\]/.test(url)) return false;
    return /^https:\/\/\S+$/i.test(url) || /^\/assets\/[A-Za-z0-9_./%-]+$/.test(url);
}

// Accepts a real array or a JSON-encoded string (hidden form field) → clean array of strings
function parseUrlList(value) {
    let list = value;
    if (typeof value === 'string') {
        if (!value.trim()) return [];
        try { list = JSON.parse(value); } catch (e) { return []; }
    }
    return Array.isArray(list) ? list.filter(v => typeof v === 'string' && v) : [];
}

function pathFromPublicUrl(url) {
    if (typeof url !== 'string') return null;
    const prefix = publicPrefix();
    if (!url.startsWith(prefix)) return null;
    const path = url.slice(prefix.length);
    return path && !path.includes('..') ? path : null;
}

module.exports = { isAllowedImageUrl, isHttpOrAssetUrl, parseUrlList, pathFromPublicUrl };