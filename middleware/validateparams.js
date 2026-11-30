const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

// Use with router.param('id', objectIdParam): a malformed id becomes a clean 404, not a 500
function objectIdParam(req, res, next, value) {
    if (!OBJECT_ID_RE.test(value)) return res.status(404).json({ success: false, message: 'Not found.' });
    next();
}

module.exports = { objectIdParam, OBJECT_ID_RE };