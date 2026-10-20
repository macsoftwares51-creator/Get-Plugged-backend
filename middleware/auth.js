// Compatibility export for protected routes. Authentication is intentionally
// cookie-based so session tokens are not exposed to frontend JavaScript.
module.exports = require("./security").requireAuth;
