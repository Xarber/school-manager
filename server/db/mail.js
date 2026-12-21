const crypto = require('node:crypto');
const nodemailer = require('nodemailer');
const { Resend } = require('resend');

let transport;

// Bind a short-lived code to its destination and purpose. A stored
// challenge by itself must not disclose a six-digit code.
function codeDigest(purpose, address, code) {
    return crypto.createHmac('sha256', process.env.JWT_SECRET)
        .update(JSON.stringify(['school-manager-otp', purpose, address, code])).digest('hex');
}

async function deliver(message) {
    const from = process.env.ICLOUD_NODEMAILER_SENDFROM;
    if (!from) throw new Error('Mail service unavailable');
    const mail = { ...message, from: '"School Manager" <' + from + '>' };
    if (process.env.EMAIL_SEND_MODE === 'resend') {
        transport ??= new Resend(process.env.RESEND_API_KEY);
        const { error } = await transport.emails.send(mail);
        if (error) throw new Error('Mail delivery failed');
    } else if (process.env.EMAIL_SEND_MODE === 'nodemailer') {
        transport ??= nodemailer.createTransport({
            host: process.env.SMTP_HOST || 'smtp.mail.me.com', port: 587, secure: false, requireTLS: true,
            connectionTimeout: 8000, socketTimeout: 10000,
            auth: { user: process.env.ICLOUD_NODEMAILER_USER, pass: process.env.ICLOUD_NODEMAILER_PWD },
        });
        const { accepted } = await transport.sendMail(mail);
        if (!accepted.length) throw new Error('Mail delivery failed');
    } else throw new Error('Mail service unavailable');
}

async function sendMail(message) {
    let timer;
    try {
        await Promise.race([
            deliver(message),
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('Mail timeout')), 12000);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { sendMail, codeDigest };
