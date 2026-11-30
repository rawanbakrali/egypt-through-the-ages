const eras = require('../data/eras');
const Place = require('./Place');

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

async function flattenPlaces() {
    const allPlaces = await Place.find({}).sort({ era: 1, category: 1 }).lean();
    return allPlaces.map(place => {
        const era = hasOwn(eras, place.era) ? eras[place.era] : {};
        const categoryInfo = (era.categories || []).find(c => c.key === place.category) || {};
        return {
            compositeId: place._id.toString(),
            eraSlug: place.era,
            eraName: era.name || place.era,
            categoryKey: place.category,
            categoryLabel: categoryInfo.label || place.category,
            name: place.name,
            location: place.fullLocation || place.location,
            image: place.image,
            thumbnails: place.thumbnails || [],
            coords: place.coords && place.coords.length === 2 ? place.coords : null,
            description: place.desc,
            history: place.history || '',
            tags: place.tags || [],
            embed3D: place.embed3D || '',
            interactive: place.interactive !== false,
            quickFacts: place.quickFacts || {},
            visitorInfo: place.visitorInfo || {},
            status: place.status,
            updatedAt: place.updatedAt
                ? place.updatedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : '—'
        };
    });
}

// { eraSlug: { name, categories: [{key, label}] } }
function buildEraCategoryMap() {
    const map = {};
    Object.keys(eras).forEach(eraSlug => {
        const era = eras[eraSlug];
        map[eraSlug] = {
            name: era.name,
            categories: (era.categories || []).map(c => ({ key: c.key, label: c.label }))
        };
    });
    return map;
}

module.exports = { flattenPlaces, buildEraCategoryMap };