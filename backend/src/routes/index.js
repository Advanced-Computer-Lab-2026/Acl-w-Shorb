import { Router } from "express";
import mongoose from "mongoose";
import authRoutes from "./authRoutes.js";
import notificationRoutes from "./notificationRoutes.js";
import userRoutes from "./userRoutes.js";
import advisorRoutes from "./advisorRoutes.js";
import studentRoutes from "./studentRoutes.js";
import offeringRoutes from "./offeringRoutes.js";
import academicRecordRoutes from "./academicRecordRoutes.js";
import swapRoutes from "./swapRoutes.js";
import courseOfferingRoutes from "./courseOfferingRoutes.js";
import courseRoutes from "./courseRoutes.js";

const router = Router();

const DB_STATES = ["disconnected", "connected", "connecting", "disconnecting"];

router.get("/health", (req, res) => {
  res.json({ status: "ok", db: DB_STATES[mongoose.connection.readyState] || "unknown" });
});

router.use("/auth", authRoutes);
router.use("/notifications", notificationRoutes);
router.use("/users", userRoutes);
router.use("/advisors", advisorRoutes);
router.use("/students", studentRoutes);
router.use("/offerings", offeringRoutes);
router.use("/academicRecord", academicRecordRoutes);
router.use("/swaps", swapRoutes);
router.use("/course-offerings", courseOfferingRoutes);
router.use("/courses", courseRoutes);

export default router;
