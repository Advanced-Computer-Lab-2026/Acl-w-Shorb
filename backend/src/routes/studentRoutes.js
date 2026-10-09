import { Router } from "express";
import * as E from "../constants/index.js";
import { assignAdvisor, getMyAdvisor, getStudents, getStudentById } from "../controllers/studentController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

router.get("/me/advisor", requireAuth, requireRole(E.ROLES.STUDENT), getMyAdvisor);
router.put("/:id/advisor", requireAuth, requireRole(E.ROLES.COORDINATOR), assignAdvisor);
router.get("/", requireAuth, requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR), getStudents);
router.get("/:id", requireAuth, requireRole(E.ROLES.COORDINATOR, E.ROLES.ADMINISTRATOR), getStudentById);

export default router;
