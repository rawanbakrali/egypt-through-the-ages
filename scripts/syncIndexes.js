// Run once after deploy and whenever you change a schema index:  npm run sync-indexes
// (app.js runs with autoIndex:false, so unique constraints are NOT created automatically.)
require('dotenv').config();
const mongoose = require('mongoose');

const names = ['User', 'Place', 'Event', 'Reviews', 'UserPlaceStatus', 'Booking'];

(async () => {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    let failed = false;
    for (const name of names) {
        const Model = require(`../models/${name}`);
        try {
            await Model.createCollection().catch(() => {});
            const dropped = await Model.syncIndexes();
            console.log(`✓ ${Model.modelName}: indexes in sync${dropped.length ? ` (dropped: ${dropped.join(', ')})` : ''}`);
        } catch (err) {
            failed = true;
            console.error(`✗ ${Model.modelName}: ${err.message}`);
            if (/duplicate key|E11000/i.test(err.message)) {
                console.error('  → Duplicate data already exists. Remove the duplicates, then run this again.');
            }
        }
    }
    await mongoose.disconnect();
    process.exit(failed ? 1 : 0);
})().catch(err => { console.error('Could not connect:', err.message); process.exit(1); });