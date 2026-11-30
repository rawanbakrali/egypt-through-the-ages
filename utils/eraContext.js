const mongoose = require('mongoose');
const eras = require('../data/eras');
const Place = require('../models/Place');
const Event = require('../models/Event');
const cache = require('./cache');

const TTL_MS = 5 * 60 * 1000;
const clip = (text, max = 220) => {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? t.slice(0, max - 1) + '…' : t;
};

function eraHeader(era) {
    return [`## ${era.name} (${era.timelineRange})`, era.overviewText ? era.overviewText.paragraph : ''].filter(Boolean).join('\n');
}

// Fallback when the database is empty or unreachable
function fromStatic() {
    return Object.values(eras).map(era => {
        const lines = (era.categories || []).map(cat => {
            const places = (era.categoryData && era.categoryData[cat.key]) || [];
            return `  ${cat.label}:\n` + places.map(p => `    - ${p.name} (${p.fullLocation || p.location}): ${clip(p.desc)}`).join('\n');
        }).join('\n');
        return [eraHeader(era), lines].filter(Boolean).join('\n');
    }).join('\n\n');
}

async function fromDatabase() {
    const [places, events] = await Promise.all([
        Place.find({ status: 'published' }).select('name era category fullLocation location desc').lean(),
        Event.find({ status: 'approved', date: { $gte: new Date(Date.now() - 86400000) } })
            .sort({ date: 1 }).limit(15).select('title date time location category').lean()
    ]);
    if (!places.length) return null;

    const sections = Object.entries(eras).map(([slug, era]) => {
        const lines = (era.categories || []).map(cat => {
            const items = places.filter(p => p.era === slug && p.category === cat.key);
            if (!items.length) return '';
            return `  ${cat.label}:\n` + items.map(p => `    - ${p.name} (${p.fullLocation || p.location}): ${clip(p.desc)}`).join('\n');
        }).filter(Boolean).join('\n');
        return [eraHeader(era), lines].filter(Boolean).join('\n');
    });

    let text = sections.join('\n\n');
    if (events.length) {
        text += '\n\n## Upcoming events on the site\n' + events.map(e =>
            `  - ${e.title} (${e.category || 'Event'}) on ${new Date(e.date).toISOString().slice(0, 10)}${e.time ? ' at ' + e.time : ''}, ${e.location}`
        ).join('\n');
    }
    return text;
}

async function getEraContext() {
    return cache.getOrSet('chat:context', TTL_MS, async () => {
        if (mongoose.connection.readyState !== 1) return fromStatic();
        try {
            return (await fromDatabase()) || fromStatic();
        } catch (err) {
            console.error('Chat context error:', err.message);
            return fromStatic();
        }
    });
}

module.exports = { getEraContext };