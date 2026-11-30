// npm run seed -- --dry-run   (preview)      npm run seed   (create missing places)
// npm run seed -- --force     (ALSO overwrite text fields of places that already exist; keeps status)
// npm run seed -- --prune     (delete places whose category no longer exists in data/eras.js)
//
// Copies the places written in data/eras.js into MongoDB. Safe to re-run: existing places are skipped.
// A place whose main image file is missing is saved as a DRAFT (so no broken image shows publicly);
// upload an image in Admin → Edit place, then publish it.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const eras = require('../data/eras');
const Place = require('../models/Place');
const Review = require('../models/Reviews');
const UserPlaceStatus = require('../models/UserPlaceStatus');
const { removeByUrls, removeReviewImages } = require('../utils/storage');

const FORCE = process.argv.includes('--force');
const DRY = process.argv.includes('--dry-run');
const PRUNE = process.argv.includes('--prune');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

// [lat, lng]. Approximate, good enough for a map pin: drag any pin in Admin → Edit place.
// Left out on purpose (not sure enough): White Monastery, District 5, Arts and Culture City, Arkan Mall.
const COORDS = {
    'Al-Azhar Mosque': [30.0457, 31.2627], 'Sultan Hassan Mosque': [30.0322, 31.2560],
    'Sayyida Zainab Mosque': [30.0293, 31.2514], 'Ibn Tulun Mosque': [30.0288, 31.2501],
    'Al-Hussein Mosque': [30.0479, 31.2625], 'Mohamed Ali Mosque': [30.0288, 31.2606],
    'Amr ibn Al-Aas Mosque': [30.0058, 31.2302], 'Al-Hakim Mosque': [30.0537, 31.2617],
    'Cairo Citadel': [30.0287, 31.2612], 'Qaitbay Citadel': [31.2139, 29.8850],
    'Museum of Islamic Art': [30.0441, 31.2567], 'Gayer-Anderson Museum': [30.0289, 31.2506],
    'Great Pyramid of Giza': [29.9792, 31.1342], 'Pyramid of Khafre': [29.9761, 31.1308],
    'Great Sphinx of Giza': [29.9753, 31.1376], 'Step Pyramid of Djoser': [29.8713, 31.2165],
    'Red Pyramid': [29.8089, 31.2064], 'Karnak Temple': [25.7188, 32.6573], 'Luxor Temple': [25.6996, 32.6391],
    'Abu Simbel': [22.3372, 31.6258], 'Temple of Hatshepsut': [25.7383, 32.6066], 'Temple of Edfu': [24.9779, 32.8737],
    'Egyptian Museum': [30.0478, 31.2336], 'Grand Egyptian Museum': [29.9947, 31.1190], 'Nubian Museum': [24.0817, 32.8864],
    'Temple of Philae': [24.0257, 32.8847], 'Temple of Kom Ombo': [24.4519, 32.9282], 'Temple of Dendera': [26.1416, 32.6700],
    'Roman Amphitheatre of Alexandria': [31.1990, 29.9053], 'Kom el-Dikka Lecture Halls': [31.1992, 29.9049],
    'Graeco-Roman Museum': [31.1986, 29.9076], 'Bibliotheca Alexandrina': [31.2089, 29.9092],
    'Hanging Church': [30.0056, 31.2303], 'Church of Saint Sergius and Bacchus': [30.0060, 31.2297],
    'Church of Saint Barbara': [30.0054, 31.2295], 'Monastery of Saint Anthony': [28.9358, 32.3583],
    'Monastery of Saint Catherine': [28.5561, 33.9762], 'Coptic Museum': [30.0049, 31.2303],
    'Abdeen Palace': [30.0426, 31.2470], 'Baron Empain Palace': [30.0869, 31.3297], 'Manial Palace': [30.0225, 31.2265],
    'Cairo Tower': [30.0459, 31.2243], 'Museum of Modern Egyptian Art': [30.0422, 31.2239], 'Cairo Opera House': [30.0433, 31.2243],
    'Zamalek Art District': [30.0626, 31.2197], 'Iconic Tower': [30.0138, 31.7359], 'Mall of Egypt': [29.9726, 31.0149],
    'City Stars': [30.0731, 31.3458], 'New Alamein City': [30.8325, 28.9540]
};

const fileExists = (url) => typeof url === 'string' && url.startsWith('/') && fs.existsSync(path.join(PUBLIC_DIR, url));

(async () => {
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set.');
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });

    const stats = { created: 0, updated: 0, skipped: 0 };
    const drafted = [];
    const noPin = [];

    for (const [eraSlug, era] of Object.entries(eras)) {
        for (const [category, items] of Object.entries(era.categoryData || {})) {
            for (const item of items) {
                const name = item.name.trim();
                const markerCoords = ((era.markersData || []).find(m => m.name.trim() === name) || {}).coords;
                const coords = COORDS[name] || markerCoords || [];
                const hasImage = fileExists(item.image);

                const fields = {
                    name, era: eraSlug, category,
                    location: item.location,
                    fullLocation: item.fullLocation || item.location,
                    image: item.image,
                    thumbnails: (item.thumbnails || []).filter(fileExists),
                    desc: item.desc || '',
                    history: item.history || '',
                    tags: item.tags || [],
                    interactive: item.interactive !== false,
                    embed3D: item.embed3D || null,
                    coords,
                    quickFacts: item.quickFacts || {},
                    visitorInfo: item.visitorInfo || {}
                };

                const existing = await Place.findOne({ era: eraSlug, name });
                if (existing) {
                    if (!FORCE) { stats.skipped++; continue; }
                    if (!DRY) { existing.set(fields); await existing.save(); } // status is left as it is
                    stats.updated++;
                    continue;
                }

                if (!hasImage) drafted.push(`${name} (${item.image})`);
                if (coords.length !== 2 && item.interactive !== false) noPin.push(name);
                if (!DRY) await Place.create({ ...fields, status: hasImage ? 'published' : 'draft' });
                stats.created++;
            }
        }
    }

    console.log(`${DRY ? '[dry run] ' : ''}created: ${stats.created}, updated: ${stats.updated}, already existed: ${stats.skipped}`);
    if (drafted.length) console.log(`\nSaved as DRAFT because the image file is missing in /public (add an image in Admin, then publish):\n - ${drafted.join('\n - ')}`);
    if (noPin.length) console.log(`\nNo map pin yet (set one in Admin → Edit place):\n - ${noPin.join('\n - ')}`);

    // Places whose era/category no longer exists in data/eras.js can't be shown anywhere
    const everyPlace = await Place.find({}).select('name era category image thumbnails').lean();
    const orphans = everyPlace.filter(p =>
        !(hasOwn(eras, p.era) && (eras[p.era].categories || []).some(c => c.key === p.category)));

    if (orphans.length) {
        console.log(`\nPlaces in a category that no longer exists:\n - ${orphans.map(p => `${p.name} (${p.era}/${p.category})`).join('\n - ')}`);
        if (PRUNE && !DRY) {
            for (const p of orphans) {
                await removeReviewImages({ placeId: p._id });
                await removeByUrls([p.image, ...(p.thumbnails || [])]);
                await Promise.all([
                    Place.deleteOne({ _id: p._id }),
                    Review.deleteMany({ placeId: p._id }),
                    UserPlaceStatus.deleteMany({ placeId: p._id })
                ]);
            }
            console.log(`Deleted ${orphans.length} place(s) with their reviews and list entries.`);
        } else {
            console.log('Run again with --prune to delete them.');
        }
    }

    await mongoose.disconnect();
})().catch(err => { console.error('Seed failed:', err.message); process.exit(1); });