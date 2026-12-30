import { Router } from "express";
import { authMiddleware, validateRequest } from "../../middlewares/index.js";
import { loginAccountLimiter, loginIpLimiter, emailLimiter, passwordLimiter, registerLimiter } from "../../middlewares/rateLimit.middleware.js";
import { registerSchema, loginSchema, updateProfileSchema, changePasswordSchema, deleteAccountSchema, confirmEmailSchema, sessionSchema } from "../../validators/auth.schema.js";
import { authController } from "../../controllers/auth.controller.js";

const router = Router();

router.post("/register", registerLimiter, validateRequest(registerSchema), authController.register);
router.post("/login", loginIpLimiter, validateRequest(loginSchema), loginAccountLimiter, authController.login);
router.get("/",authMiddleware ,authController.userInfo);
router.patch("/", authMiddleware, passwordLimiter, validateRequest(updateProfileSchema), authController.updateProfile);
router.delete("/", authMiddleware, passwordLimiter, validateRequest(deleteAccountSchema), authController.deleteAccount);
router.post("/password", authMiddleware, passwordLimiter, validateRequest(changePasswordSchema), authController.changePassword);
router.post("/logout-everywhere", authMiddleware, authController.logoutEverywhere);
router.post("/logout", authMiddleware, authController.logout);
router.get("/sessions", authMiddleware, authController.listSessions);
router.delete("/sessions/:id", authMiddleware, validateRequest(sessionSchema), authController.endSession);
router.post("/email/send-code", authMiddleware, emailLimiter, authController.sendEmailCode);
router.post("/email/confirm", authMiddleware, validateRequest(confirmEmailSchema), authController.confirmEmail);

export default router;