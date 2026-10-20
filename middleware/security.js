const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const isProduction = process.env.NODE_ENV === "production";
const SESSION_COOKIE = isProduction ? "__Host-shopsphere_session" : "shopsphere_session";
const CSRF_COOKIE = "shopsphere_csrf";

const buckets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, 60_000).unref();

function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  return (req, res, next) => {
    const bucketKey = `${key(req)}:${req.path}`;
    const now = Date.now();
    let bucket = buckets.get(bucketKey);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(bucketKey, bucket);
    }
    bucket.count += 1;
    res.setHeader("Retry-After", Math.ceil((bucket.resetAt - now) / 1000));
    if (bucket.count > max) return res.status(429).json({ error: "Too many requests. Try again later." });
    next();
  };
}

function parseCookies(req) {
  return String(req.headers.cookie || "").split(";").reduce((cookies, part) => {
    const separator = part.indexOf("=");
    if (separator < 0) return cookies;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key) {
      try { cookies[key] = decodeURIComponent(value); } catch (_error) { /* Ignore malformed cookies. */ }
    }
    return cookies;
  }, {});
}

function cookieOptions({ httpOnly = false, maxAge = 900_000 } = {}) {
  // None is required because the deployed static frontend and API are separate sites.
  // In production this remains Secure; same-origin deployments can use SameSite=Strict.
  const sameSite = isProduction ? "None" : "Lax";
  return `Path=/; Max-Age=${Math.floor(maxAge / 1000)}; SameSite=${sameSite}${isProduction ? "; Secure" : ""}${httpOnly ? "; HttpOnly" : ""}`;
}

function setAuthCookie(res, token) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieOptions({ httpOnly: true, maxAge: 7_200_000 })}`);
}

function clearAuthCookie(res) {
  res.append("Set-Cookie", `${SESSION_COOKIE}=; ${cookieOptions({ httpOnly: true, maxAge: 0 })}`);
}

function issueCsrfCookie(res) {
  const token = crypto.randomBytes(32).toString("base64url");
  res.append("Set-Cookie", `${CSRF_COOKIE}=${token}; ${cookieOptions()}`);
  return token;
}

function requireCsrf(req, res, next) {
  const cookies = parseCookies(req);
  const headerToken = String(req.get("X-CSRF-Token") || "");
  const cookieToken = String(cookies[CSRF_COOKIE] || "");
  const matches = headerToken.length === cookieToken.length && cookieToken.length > 0 && crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(cookieToken));
  if (!matches) return res.status(403).json({ error: "Request could not be verified." });
  next();
}

function requireAuth(req, res, next) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return res.status(401).json({ error: "Authentication required." });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"], issuer: "shopsphere" });
    next();
  } catch (_error) {
    return res.status(401).json({ error: "Authentication required." });
  }
}

function createSession(user) {
  return jwt.sign(
    { sub: String(user._id), email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: "2h", issuer: "shopsphere" }
  );
}

module.exports = {
  CSRF_COOKIE,
  clearAuthCookie,
  createSession,
  issueCsrfCookie,
  parseCookies,
  rateLimit,
  requireAuth,
  requireCsrf,
  setAuthCookie,
  SESSION_COOKIE
};
