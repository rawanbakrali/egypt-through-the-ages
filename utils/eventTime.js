const DAY_MS = 24 * 60 * 60 * 1000;

// Events store dates only (midnight UTC). A multi-day event also has an endDate.
// "Started" = the first day has begun, "ended" = the last day has fully passed.
function eventState(date, endDate, now = new Date()) {
    const start = date ? new Date(date).getTime() : NaN;
    if (Number.isNaN(start)) return { hasStarted: false, hasEnded: false };
    const endRaw = endDate ? new Date(endDate).getTime() : NaN;
    const last = Number.isNaN(endRaw) || endRaw < start ? start : endRaw;
    return { hasStarted: start <= now.getTime(), hasEnded: last + DAY_MS <= now.getTime() };
}

const fmt = (d, opts) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });

// "20 Nov 2026", "20–23 Nov 2026", "28 Nov – 2 Dec 2026", "30 Dec 2026 – 2 Jan 2027"
function formatEventDates(date, endDate) {
    if (!date) return '';
    const start = new Date(date);
    const full = { day: 'numeric', month: 'short', year: 'numeric' };
    const end = endDate ? new Date(endDate) : null;
    if (!end || Number.isNaN(end.getTime()) || end <= start) return fmt(start, full);

    const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
    if (sameYear && start.getUTCMonth() === end.getUTCMonth()) return `${start.getUTCDate()}–${fmt(end, full)}`;
    if (sameYear) return `${fmt(start, { day: 'numeric', month: 'short' })} – ${fmt(end, full)}`;
    return `${fmt(start, full)} – ${fmt(end, full)}`;
}

module.exports = { eventState, formatEventDates, DAY_MS };