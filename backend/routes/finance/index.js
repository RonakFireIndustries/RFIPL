import express from "express";
import accountsRoutes from "./accountsRoutes.js";
import journalsRoutes from "./journalsRoutes.js";
import ledgerRoutes from "./ledgerRoutes.js";
import receivablesRoutes from "./receivablesRoutes.js";
import payablesRoutes from "./payablesRoutes.js";
import expensesRoutes from "./expensesRoutes.js";
import budgetsRoutes from "./budgetsRoutes.js";
import taxesRoutes from "./taxesRoutes.js";
import integrationsRoutes from "./integrationsRoutes.js";

const router = express.Router();

router.use(accountsRoutes);
router.use(journalsRoutes);
router.use(ledgerRoutes);
router.use(receivablesRoutes);
router.use(payablesRoutes);
router.use(expensesRoutes);
router.use(budgetsRoutes);
router.use(taxesRoutes);
router.use(integrationsRoutes);

export default router;
