require("dotenv").config();

const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const connectDB = require("./config/database");
const productRoutes = require("./routes/products");
const requestRoutes = require("./routes/requests");
const reviewRoutes = require("./routes/Review");
const SellerRequestRoutes = require("./routes/SellerRequest");
const chatRoutes = require("./routes/chat");
const categoryRoutes = require("./routes/categories");
const authRoutes = require("./routes/auth");

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const app = express();
app.set("trust proxy", 1);

if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") {
  throw new Error("JWT_SECRET must be configured in production.");
}
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
  console.warn("JWT_SECRET is not configured; sessions will be invalidated when this process restarts.");
}

/* ---------- CONNECT DATABASE ---------- */
connectDB();

/* ---------- MIDDLEWARE (MUST COME FIRST) ---------- */

const allowedOrigins = new Set([
  "https://macsoftwares51-creator.github.io",
  ...(process.env.FRONTEND_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean)
]);

app.use(cors({
  origin(origin, callback) {
    if (!origin && process.env.NODE_ENV !== "production") return callback(null, true);
    if (origin === "null" && process.env.ALLOW_FILE_ORIGIN === "true") return callback(null, true);
    return callback(null, allowedOrigins.has(origin));
  },
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-CSRF-Token"],
  credentials: true
}));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self';");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ limit: "2mb", extended: false }));
app.use("/auth", authRoutes);
app.use("/requests", requestRoutes);
app.use("/Review", reviewRoutes);
app.use("/SellerRequest", SellerRequestRoutes);
app.use("/ai-chat", chatRoutes);
app.use("/categories", categoryRoutes);
// Serve the static HTML page
app.use(express.static('public')); 

// The API Route
app.use('/proof', require('./routes/proof'));

/* ---------- ROUTES ---------- */

app.post("/admin-login", (req, res) => {
  const { password } = req.body;

  if (password === ADMIN_PASSWORD) {
    res.json({ success: true });
  } else {
    res.json({ success: false });
  }
});

app.use("/products", productRoutes);

app.get("/", (req, res) => {
  res.send("Get Plugged API running");
});

/* ---------- SERVER ---------- */
const PORT = process.env.PORT || 10000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("Server running on", PORT);
});
