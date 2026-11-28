import { Router } from "express";
import { blogAdminRouter } from "./blog-admin.js";
import { blogAuthRouter } from "./blog-auth.js";
import { blogPublicRouter } from "./blog-public.js";

const router = Router();
router.use("/auth", blogAuthRouter);
router.use("/admin", blogAuthRouter);
router.use("/admin", blogAdminRouter);
router.use("/", blogPublicRouter);

export default router;
