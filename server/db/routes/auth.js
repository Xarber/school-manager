const express = require('express');
const nodemailer = require('nodemailer');
const resend = require("resend");
const crypto = require('crypto');
const { UserInfo, UserData } = require('../models/User'); // Adjust path
const { Account } = require('../models/Account');
const { Verification } = require('../models/Verification');
const { Debug } = require('../models/Debug');
const { createSessionToken } = require('../session');
const paths = require('./paths.js');
const speakeasy = require('speakeasy');
const handlebars = require('handlebars');
const fs = require('fs');

function verify2FA(user, token, window = 1) {
  return speakeasy.totp.verify({
    secret: user.base32,
    encoding: 'base32',
    token: token,
    window // tolleranza (±30 sec)
  });
}

let transporter;

if (process.env.EMAIL_SEND_MODE === 'resend') {
  transporter = new resend.Resend(process.env.RESEND_API_KEY);
} else if (process.env.EMAIL_SEND_MODE === 'nodemailer') {
  transporter = nodemailer.createTransport({
    host: 'smtp.mail.me.com',
    port: 587,
    secure: false,

    auth: {
      user: process.env.ICLOUD_NODEMAILER_USER,
      pass: process.env.ICLOUD_NODEMAILER_PWD
    },
    requireTLS: true
  });
}

const sendWithTimeout = (promise, ms = 10000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Email timeout")), ms)
    )
]);

// Middleware to validate JWT token and attach req.user
const authenticateToken = require('../middleware/auth');
const path = require('path');

const router = express.Router();

const attempts = new Map();

function limitAttempts(scope, key, maxAttempts, windowMs) {
  const now = Date.now();
  if (attempts.size > 10_000) {
    for (const [storedKey, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(storedKey);
    }
  }
  const bucketKey = `${scope}:${key}`;
  const existing = attempts.get(bucketKey);
  const bucket = existing && existing.resetAt > now
    ? existing
    : { count: 0, resetAt: now + windowMs };

  bucket.count += 1;
  attempts.set(bucketKey, bucket);
  return bucket.count <= maxAttempts;
}

function normaliseEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length > 3 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

function emailQuery(email) {
  return new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
}

// POST /api/auth/send - Send verification code
router.post(paths.authenticate, async (req, res) => {
  try {
    const email = normaliseEmail(req.body.email);
    if (!email) return res.status(400).json({ error: req.t("errors.email_required") });
    if (!limitAttempts('send-ip', req.ip, 10, 15 * 60 * 1000)
      || !limitAttempts('send-email', email, 3, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many verification requests. Try again later.' });
    }

    const code = crypto.randomInt(100000, 999999).toString(); // 6-digit code

    // Delete old code if exists
    await Verification.deleteOne({ email });

    // Save new code
    await Verification.create({ email, code });

    let words = req.t("emails.otp.words");
    let emailCode = words[Math.floor(Math.random() * words.length)] // Date.now().toString().slice(-6);
    
    const templatePath = path.join(__dirname, '../models/otp.html');
    const emailHTML = fs.readFileSync(templatePath, 'utf8');
    const template = handlebars.compile(emailHTML);
    const html = template({ 
      code,
      emailCode,
      title: req.t("emails.otp.html.title"),
      subtitle: req.t("emails.otp.html.subtitle"),
      infoExpires: req.t("emails.otp.html.info.expires"),
      infoPrivate: req.t("emails.otp.html.info.private"),
      infoWord: req.t("emails.otp.html.info.word"),
      footerCopy: req.t("emails.otp.html.footer.copy"),
      footerIgnore: req.t("emails.otp.html.footer.ignore")
    });

    // Send email
    const mailOptions = {
      from: `"School Manager" <${process.env.ICLOUD_NODEMAILER_SENDFROM}>`,
      to: email,
      subject: req.t("emails.otp.subject", { emoji: emailCode.split(" ")[1] }),
      text: req.t("emails.otp.text", { code, emailCode }),
      html
    };

    try {
      if (process.env.EMAIL_SEND_MODE === 'resend') await sendWithTimeout(transporter.emails.send(mailOptions));
      if (process.env.EMAIL_SEND_MODE === 'nodemailer') await sendWithTimeout(transporter.sendMail(mailOptions));
    } catch(e) {
      console.warn(`[AUTH] Failed to send verification code to ${email}, code: ${emailCode}\n`);
      if (!process.argv.includes("-o") && !process.argv.includes("--force-online")) throw e;
    }

    console.log(`[AUTH] Sent verification code to ${email}, code: ${emailCode}\n`);
    
    res.json({ success: true, message: req.t("messages.otp_sent"), code: emailCode });
  } catch (error) {
    console.error('Send error:', error);
    res.status(500).json({ error: req.t("errors.request_responses.fail.send_otp"), dbError: error });
  }
});

// POST /api/auth/verify - Check/verify code
router.post(paths.authenticateOtp, async (req, res) => {
  try {
    const email = normaliseEmail(req.body.email);
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : null;
    if (!code || !email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: req.t("errors.code_email_required") });
    if (!limitAttempts('verify', `${req.ip}:${email}`, 10, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many verification attempts. Try again later.' });
    }

    // Check if user exists
    let isParent = false;
    let userInfo = await UserInfo.findOne({ email: emailQuery(email) });
    if (!userInfo) {
      userInfo = await UserInfo.findOne({ parentemail: emailQuery(email) });
      if (userInfo) isParent = true;
    }
    let userData = (userInfo && await UserData.findOne({ userid: userInfo.userid })) || null;
    let debugData = (userInfo && await Debug.findOne({ userid: userInfo.userid })) || null;
    let account = (userInfo && await Account.findOne({ userid: userInfo.userid })) || null;

    if (!userInfo || !account?.active || account.locked || !userData || !debugData) {
      return res.status(400).json({ error: req.t("errors.invalid_otp") });
    }

    // Consume an unexpired email code in the same operation that verifies it.
    const verification = await Verification.findOneAndDelete({
      email, code, createdAt: { $gt: new Date(Date.now() - 300_000) },
    });
    const backupCode = account.otpbackup?.base32 && verify2FA(account.otpbackup, code);
    if (!verification && !backupCode) {
      return res.status(400).json({ error: req.t("errors.invalid_otp") });
    }

    const { token } = await createSessionToken({
      account,
      userData,
      userInfo,
      debugData,
      parent: isParent,
      legacyProofAt: verification ? new Date() : undefined,
      req,
    });

    res.json({
      success: true,
      token,
      email,
      isNewUser: false
    });
  } catch (error) {
    console.error('Verify error:', error);
    res.status(500).json({ error: req.t("errors.request_responses.fail.login"), dbError: error });
  }
});

router.post(paths.dbMe, authenticateToken, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: req.t("errors.unauthorized") });
  try {
    const user = await UserInfo.findOne({ _id: req.user.userinfo_id }).lean();
    if (!user) return res.status(404).json({ error: req.t("errors.user_not_found") });
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ error: req.t("errors.request_responses.fail.get_user"), dbError: error });
  }
});

router.post(paths.dbMe + paths.dbUpdate, authenticateToken, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: req.t("errors.unauthorized") });
  try {
    const user = await UserInfo.findOne({ _id: req.user.userinfo_id }).lean();
    if (!user) return res.status(404).json({ error: req.t("errors.user_not_found") });

    const { name, surname } = req.body;
    if (req.body.email !== undefined) {
      const requestedEmail = normaliseEmail(req.body.email);
      if (!requestedEmail || requestedEmail !== user.email) {
        return res.status(400).json({ error: 'Email changes require verification.' });
      }
    }
    

    await UserInfo.updateOne(
      { userid: req.user.userid },
      { $set: {name, surname, editedAt: Date.now()} },
    ).lean();
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: req.t("errors.request_responses.fail.update_user"), dbError: error });
  }
});

module.exports = router;
