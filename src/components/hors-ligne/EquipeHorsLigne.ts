/** La file d'envoi du chef, quand le hors ligne est ouvert pour son compte ; null : enregistrement direct. */
import { createContext } from "react";
import type { Proprio } from "@/lib/hors-ligne/envois";

export const EquipeHorsLigne = createContext<Proprio | null>(null);
