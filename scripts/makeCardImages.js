// Creates small WebP copies for the grid cards in public/assets/eras/cards/.
// Originals are NEVER modified. Delete the "cards" folder to undo everything.
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');

const SRC = path.join(__dirname, '..', 'public', 'assets', 'eras');
const OUT = path.join(SRC, 'cards');
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';

(async () => {
    await fs.mkdir(OUT, { recursive: true });
    let count = 0, before = 0, after = 0;

    for (const name of await fs.readdir(SRC)) {
        if (!/\.(jpe?g|png|avif)$/i.test(name)) continue;
        const input = path.join(SRC, name);
        const output = path.join(OUT, path.parse(name).name + '.webp');

        try {
            if ((await fs.stat(output)).mtimeMs > (await fs.stat(input)).mtimeMs) continue; // already up to date
        } catch (e) { /* not created yet */ }

        await sharp(input).rotate().resize({ width: 640, withoutEnlargement: true }).webp({ quality: 82 }).toFile(output);
        const a = (await fs.stat(input)).size, b = (await fs.stat(output)).size;
        before += a; after += b; count++;
        console.log(`${name}: ${mb(a)} → ${mb(b)}`);
    }
    console.log(`\n${count} card images created (${mb(before)} → ${mb(after)}). Originals untouched.`);
})();