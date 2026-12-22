const express = require("express");
const router = express.Router();
const { registerUser, loginUser, demoLogin, getSession } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { authLimiter, demoLimiter } = require("../middleware/rateLimit");

router.post("/register", authLimiter, registerUser);
router.post("/login", authLimiter, loginUser);
router.post("/demo", demoLimiter, demoLogin);
router.get("/me", protect, getSession);

module.exports = router;
