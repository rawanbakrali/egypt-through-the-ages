const REQUIRED = ['MONGODB_URI', 'JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_BUCKET'];
const RECOMMENDED = {
    GMAIL_USER: 'password-reset emails will fail',
    GMAIL_APP_PASSWORD: 'password-reset emails will fail',
    OPENROUTER_API_KEY: 'the chatbot will answer "unavailable"',
    OPENROUTER_MODEL: 'the chatbot will answer "unavailable"'
};

function validateEnv() {
    const problems = [];
    const missing = REQUIRED.filter(k => !process.env[k]);
    if (missing.length) problems.push(`Missing required env vars: ${missing.join(', ')}`);
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
        problems.push('JWT_SECRET must be at least 32 characters.');
    }
    if (process.env.NODE_ENV === 'production' && !process.env.APP_URL) {
        problems.push('APP_URL is required in production (used to build password-reset links).');
    }
    Object.entries(RECOMMENDED).forEach(([key, effect]) => {
        if (!process.env[key]) console.warn(`⚠️  ${key} is not set — ${effect}.`);
    });
    if (problems.length) {
        const msg = `Configuration error:\n - ${problems.join('\n - ')}`;
        console.error(msg);
        throw new Error(msg);
    }
}

module.exports = { validateEnv };