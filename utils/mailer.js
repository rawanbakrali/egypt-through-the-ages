const nodemailer = require('nodemailer');

// Lets serverless finish an email after the response has been sent
let waitUntil = null;
try { ({ waitUntil } = require('@vercel/functions')); } catch (e) { /* not installed: fall back below */ }
function runInBackground(promise) {
    try {
        if (waitUntil) return waitUntil(promise);
    } catch (e) { /* ignore */ }
    promise.catch(() => {});
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let transporter = null;

// SMTP_* variables (Brevo, Resend SMTP, Mailgun…) win; otherwise Gmail with an app password
function getTransporter() {
    if (transporter) return transporter;
    if (process.env.SMTP_HOST) {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            secure: process.env.SMTP_SECURE === 'true',
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        });
    } else {
        transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD }
        });
    }
    return transporter;
}

// `introHtml` and `footnote` must already be safe HTML
function layout(heading, introHtml, url, buttonLabel, footnote) {
    return `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
            <h2 style="color: #050505;">${heading}</h2>
            <p>${introHtml}</p>
            <p>
                <a href="${url}" style="display: inline-block; background: #050505; color: #F5F5F5; padding: 12px 24px; border-radius: 999px; text-decoration: none; margin: 16px 0;">
                    ${buttonLabel}
                </a>
            </p>
            <p style="color: #666; font-size: 13px;">${footnote}</p>
        </div>`;
}

async function send({ to, subject, text, html }) {
    const from = process.env.MAIL_FROM || `"Egypt Through the Ages" <${process.env.GMAIL_USER}>`;
    // The plain-text part helps deliverability (spam filters dislike HTML-only mail)
    await getTransporter().sendMail({ from, to, subject, text, html });
}

async function sendPasswordResetEmail(toEmail, resetUrl) {
    await send({
        to: toEmail,
        subject: 'Reset your password',
        text: `You asked to reset your password for Egypt Through the Ages.\n\nOpen this link to choose a new one (it expires in 1 hour):\n${resetUrl}\n\nIf you didn't ask for this, you can ignore this email.`,
        html: layout('Reset your password', 'You requested to reset your password for Egypt Through the Ages.', resetUrl, 'Reset Password',
            "This link expires in 1 hour. If you didn't request this, you can safely ignore this email.")
    });
}

async function sendVerificationEmail(toEmail, verifyUrl) {
    await send({
        to: toEmail,
        subject: 'Confirm your email address',
        text: `Welcome to Egypt Through the Ages!\n\nConfirm your email address to start posting reviews, saving places and submitting events (the link expires in 24 hours):\n${verifyUrl}\n\nIf you didn't create an account, you can ignore this email.`,
        html: layout('Confirm your email', 'Welcome to Egypt Through the Ages! Confirm your email address to start posting reviews, saving places and submitting events.', verifyUrl, 'Confirm Email',
            "This link expires in 24 hours. If you didn't create an account, you can safely ignore this email.")
    });
}

// Tells the person who submitted an event what the admin decided
async function sendEventDecisionEmail(toEmail, { title, approved, reason, eventUrl, profileUrl }) {
    if (approved) {
        await send({
            to: toEmail,
            subject: `Your event "${title}" is now live`,
            text: `Good news: your event "${title}" has been approved and is now published.\n\nSee it here:\n${eventUrl}`,
            html: layout('Your event is live', `Good news: your event <strong>${esc(title)}</strong> has been approved and is now published.`, eventUrl, 'View event', 'Thank you for contributing to Egypt Through the Ages.')
        });
        return;
    }
    await send({
        to: toEmail,
        subject: `About your event "${title}"`,
        text: `Thank you for submitting "${title}". After review we weren't able to publish it.${reason ? `\n\nReason: ${reason}` : ''}\n\nYou can see all your submissions here:\n${profileUrl}`,
        html: layout('We couldn\'t publish your event', `Thank you for submitting <strong>${esc(title)}</strong>. After review we weren't able to publish it.${reason ? `<br><br><strong>Reason:</strong> ${esc(reason)}` : ''}`, profileUrl, 'My submissions', 'You are welcome to submit another event.')
    });
}

module.exports = { sendPasswordResetEmail, sendVerificationEmail, sendEventDecisionEmail, runInBackground };