const { deliverToken } = require('../webSession');
const { legacyWrite } = require('../legacyRollout');
const express = require('express');
const { codeDigest } = require('../mail');
const crypto = require('crypto');
const { UserInfo, UserData } = require('../models/User');
const { Account } = require('../models/Account');
const { Verification } = require('../models/Verification');
const { Debug } = require('../models/Debug');
const { createSessionToken } = require('../session');
const paths = require('./paths.js');
const speakeasy = require('speakeasy');
const handlebars = require('handlebars');
const fs = require('fs');

// A legacy authenticator can restore read access. Only a fresh owner
// email or a verified passkey can authorize the permanent account link.
async function useAuthenticator(account, token) {
  const secret = account.otpbackup?.base32;
  if (!secret) return false;
  const time = Math.floor(Date.now() / 1000);
  const match = speakeasy.totp.verifyDelta({ secret, encoding: 'base32', token, time, step: 30, window: 1 });
  if (!match) return false;
  const step = Math.floor(time / 30) + match.delta;

  // Claim the matched time step atomically, including a code accepted
  // with clock skew. Two requests cannot both use the same window.
  const result = await Account.updateOne({
    _id: account._id, active: true, locked: { $ne: true }, 'otpbackup.base32': secret,
    $or: [{ 'otpbackup.lastStep': { $exists: false } }, { 'otpbackup.lastStep': { $lt: step } }],
  }, { $set: { 'otpbackup.lastStep': step } });
  return result.modifiedCount === 1;
}

// Middleware to validate JWT token and attach req.user
const authenticateToken = require('../middleware/auth');
const path = require('path');

const router = express.Router();

// Like the shared middleware, keep attempts on the serving app. Separate
// instances of the router must never consume another service's quota.
const instances = new WeakMap();

function limitAttempts(app, scope, key, maxAttempts, windowMs) {
  if (!instances.has(app)) instances.set(app, new Map());
  const attempts = instances.get(app);
  const now = Date.now();
  if (attempts.size > 10_000) {
    for (const [storedKey, value] of attempts) {
      if (value.resetAt <= now) attempts.delete(storedKey);
    }
  }
  const bucketKey = `${scope}:${key}`;
  const existing = attempts.get(bucketKey);
  if (!existing && attempts.size >= 50_000) return false;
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
    if (!limitAttempts(req.app, 'send-ip', req.ip, 10, 15 * 60 * 1000)
      || !limitAttempts(req.app, 'send-email', email, 3, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many verification requests. Try again later.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString(); // 6-digit code

    const digest = codeDigest('legacy', email, code);
    await Verification.updateOne({ email }, { $set: { code: digest, createdAt: new Date() } }, { upsert: true });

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
      to: email,
      subject: req.t("emails.otp.subject", { emoji: emailCode.split(" ")[1] }),
      text: req.t("emails.otp.text", { code, emailCode }),
      html
    };

    try {
      await req.app.locals.sendMail(mailOptions);
    } catch (error) {
      await Verification.deleteOne({ email, code: digest });
      throw error;
    }

    res.json({ success: true, message: req.t("messages.otp_sent"), code: emailCode });
  } catch (error) {
    console.warn('Legacy code delivery failed.');
    res.status(500).json({ error: req.t("errors.request_responses.fail.send_otp") });
  }
});

// POST /api/auth/verify - Check/verify code
router.post(paths.authenticateOtp, async (req, res) => {
  try {
    const email = normaliseEmail(req.body.email);
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : null;
    if (!code || !email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: req.t("errors.code_email_required") });
    if (!limitAttempts(req.app, 'verify', `${req.ip}:${email}`, 10, 15 * 60 * 1000)
        || !limitAttempts(req.app, 'verify-email', email, 15, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Too many verification attempts. Try again later.' });
    }

    // Only existing School Manager accounts can use this migration route.
    let isParent = false;
    let userInfo = await UserInfo.findOne({ email: emailQuery(email) });
    if (!userInfo) {
      userInfo = await UserInfo.findOne({ parentemail: emailQuery(email) });
      if (userInfo) isParent = true;
    }
    let userData = (userInfo && await UserData.findOne({ userid: userInfo.userid })) || null;
    let debugData = (userInfo && await Debug.findOne({ userid: userInfo.userid })) || null;
    let account = (userInfo && await Account.findOne({ userid: userInfo.userid })) || null;

    if (!userInfo || !account?.active || account.locked || account.xcenterSubject || !userData || !debugData) {
      return res.status(400).json({ error: req.t("errors.invalid_otp") });
    }

    // Consume an unexpired email code in the same operation that verifies it.
    const verification = await Verification.findOneAndDelete({
      email, code: codeDigest('legacy', email, code), createdAt: { $gt: new Date(Date.now() - 300_000) },
    });
    if (!verification && (isParent || !await useAuthenticator(account, code))) {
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
      token: deliverToken(req, res, token),
      email,
      isNewUser: false
    });
  } catch (error) {
    console.warn('Legacy code verification failed.');
    res.status(500).json({ error: req.t("errors.request_responses.fail.login") });
  }
});

router.post(paths.dbMe, authenticateToken, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: req.t("errors.unauthorized") });
  try {
    if (req.provider || req.user.parent) return res.sendStatus(403);
    const user = await UserInfo.findOne({ _id: req.user.userinfo_id }).lean();
    if (!user) return res.status(404).json({ error: req.t("errors.user_not_found") });
    res.json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ error: req.t("errors.request_responses.fail.get_user") });
  }
});

router.post(paths.dbMe + paths.dbUpdate, authenticateToken, legacyWrite, async (req, res) => {
  if (!req.user) return res.status(401).json({ error: req.t("errors.unauthorized") });
  try {
    if (req.provider || req.user.parent) return res.sendStatus(403);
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
    res.status(500).json({ error: req.t("errors.request_responses.fail.update_user") });
  }
});

module.exports = router;
