// npm run check-supabase — tells you exactly what's wrong with image storage.
require('dotenv').config();
const { supabase, bucket } = require('../utils/supabaseClient');

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

function fail(msg, hint) {
    console.error(`✗ ${msg}`);
    if (hint) console.error(`  → ${hint}`);
    process.exit(1);
}

(async () => {
    console.log(`Project: ${process.env.SUPABASE_URL}\nBucket:  ${bucket}\n`);

    const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
    if (listErr) {
        fail(`Cannot reach Supabase Storage: ${listErr.message}`,
            'The project is probably PAUSED (dashboard → Restore), or SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY is wrong or was revoked.');
    }
    console.log('✓ Connected to Supabase');

    const found = buckets.find(b => b.name === bucket);
    if (!found) fail(`Bucket "${bucket}" does not exist.`, 'Run: npm run setup-bucket');
    console.log(`✓ Bucket exists (public: ${found.public})`);
    if (!found.public) fail('Bucket is not public, so image URLs will 404.', 'Dashboard → Storage → bucket → make it public.');

    const testPath = `healthcheck/${Date.now()}.png`;
    const { error: upErr } = await supabase.storage.from(bucket).upload(testPath, PNG_1PX, { contentType: 'image/png' });
    if (upErr) fail(`Upload failed: ${upErr.message}`, 'Check the key is the service-role/secret key, and the bucket allows image/png.');
    console.log('✓ Upload works');

    const { data } = supabase.storage.from(bucket).getPublicUrl(testPath);
    const res = await fetch(data.publicUrl);
    console.log(res.ok ? '✓ Public URL is reachable' : `✗ Public URL returned ${res.status}`);

    await supabase.storage.from(bucket).remove([testPath]);
    console.log('✓ Cleanup done\n\nStorage is healthy. If the live site still fails, your VERCEL env vars differ from this .env — fix them and redeploy.');
})().catch(err => fail(err.message, 'Network or URL problem — is SUPABASE_URL exactly https://<ref>.supabase.co ?'));