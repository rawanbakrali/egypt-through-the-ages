const express = require('express');
const router = express.Router();
const { requireAdminPage } = require('../middleware/auth');
const pageController = require('../controllers/pageController');
const Event = require('../models/Event');
const eras = require('../data/eras');

router.get('/', pageController.home);
router.get('/era/:slug', pageController.eraPage);
router.get('/admin', requireAdminPage, pageController.adminDashboard);
router.get('/profile', pageController.profile);

router.get('/about', pageController.staticPage('about'));
router.get('/privacy', pageController.staticPage('privacy'));
router.get('/terms', pageController.staticPage('terms'));
router.get('/contact', pageController.staticPage('contact'));

// ---------- SEO ----------
const siteBase = (req) => (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
const xmlEscape = (s) => String(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

router.get('/robots.txt', (req, res) => {
    res.type('text/plain').send(
        `User-agent: *\nDisallow: /admin\nDisallow: /profile\nDisallow: /reset-password/\nDisallow: /chat\n\nSitemap: ${siteBase(req)}/sitemap.xml\n`
    );
});

router.get('/sitemap.xml', async (req, res, next) => {
    try {
        const site = siteBase(req);
        const pages = ['/', '/events', '/about', '/privacy', '/terms', '/contact', ...Object.keys(eras).map(s => `/era/${s}`)];
        const events = await Event.find({ status: 'approved' }).select('slug updatedAt').lean();

        const entries = [
            ...pages.map(p => ({ loc: site + p })),
            ...events.map(e => ({ loc: `${site}/event/${encodeURIComponent(e.slug)}`, lastmod: e.updatedAt ? e.updatedAt.toISOString().slice(0, 10) : null }))
        ];
        const body = entries.map(e =>
            `  <url><loc>${xmlEscape(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`).join('\n');

        res.set('Cache-Control', 'public, max-age=3600');
        res.type('application/xml').send(
            `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`
        );
    } catch (err) {
        next(err);
    }
});

module.exports = router;