const { supabase, bucket } = require('./supabaseClient');
const { pathFromPublicUrl } = require('./imageUrl');

// Never throws: cleanup must not break the request that triggered it.
async function removeByUrls(urls) {
    const paths = (urls || []).map(pathFromPublicUrl).filter(Boolean);
    if (!paths.length) return;
    try {
        const { error } = await supabase.storage.from(bucket).remove(paths);
        if (error) console.error('Supabase cleanup error:', error.message);
    } catch (err) {
        console.error('Supabase cleanup error:', err.message);
    }
}

async function removeReviewImages(filter) {
    try {
        const Review = require('../models/Reviews');
        const docs = await Review.find(filter).select('images').lean();
        await removeByUrls(docs.flatMap(d => d.images || []));
    } catch (err) {
        console.error('Review image cleanup error:', err.message);
    }
}

module.exports = { removeByUrls, removeReviewImages };