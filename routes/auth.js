const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const {
  clearAuthCookie,
  createSession,
  issueCsrfCookie,
  rateLimit,
  requireAuth,
  requireCsrf,
  setAuthCookie
} = require("../middleware/security");

const router = express.Router();
const emailPattern = /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const namePattern = /^[A-Za-z][A-Za-z .'-]{1,49}$/;
const commonPasswords = new Set(["password123!", "password123", "password!", "qwerty123!", "letmein123!"]);
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, key: (req) => `${req.ip}:${String(req.body?.email || "").toLowerCase()}` });
const registrationLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5 });

function validateRegistration(body) {
  const name = String(body?.name || "").trim().replace(/\s+/g, " ");
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  if (!namePattern.test(name) || !emailPattern.test(email) || email.length > 254) return null;
  if (password.length < 12 || password.length > 128 || commonPasswords.has(password)) return null;
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) return null;
  return { name, email, password };
}

function publicUser(user) {
  return { id: String(user._id), name: user.name, email: user.email, role: user.role };
}

router.get("/csrf", (_req, res) => {
  const token = issueCsrfCookie(res);
  res.json({ csrfToken: token });
});

router.post("/register", registrationLimiter, requireCsrf, async (req, res) => {
  const input = validateRegistration(req.body);
  if (!input) return res.status(400).json({ error: "Use a valid name, email, and strong password." });
  try {
    const exists = await User.exists({ email: input.email });
    if (exists) return res.status(409).json({ error: "Unable to create this account." });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await User.create({ name: input.name, email: input.email, passwordHash });
    setAuthCookie(res, createSession(user));
    return res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: "Unable to create this account." });
    console.error("Registration failed", { code: error.code, message: error.message });
    return res.status(500).json({ error: "Unable to create this account right now." });
  }
});

router.post("/login", loginLimiter, requireCsrf, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!emailPattern.test(email) || password.length < 1 || password.length > 128) return res.status(401).json({ error: "Invalid email or password." });
  try {
    const user = await User.findOne({ email }).select("+passwordHash");
    const valid = user ? await bcrypt.compare(password, user.passwordHash) : await bcrypt.hash(password, 12).then((hash) => bcrypt.compare(password, hash));
    if (!user || !valid) return res.status(401).json({ error: "Invalid email or password." });
    setAuthCookie(res, createSession(user));
    return res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("Login failed", { ip: req.ip, code: error.code });
    return res.status(500).json({ error: "Unable to sign in right now." });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.sub).select("name email role").lean();
    if (!user) return res.status(401).json({ error: "Authentication required." });
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error("Session lookup failed", { code: error.code });
    res.status(500).json({ error: "Unable to verify the session right now." });
  }
});

router.post("/logout", requireCsrf, (req, res) => {
  clearAuthCookie(res);
  res.json({ success: true });
});

module.exports = router;
