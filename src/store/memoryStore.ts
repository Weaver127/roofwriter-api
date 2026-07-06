/**
 * In-memory store — scaffold placeholder only. Swap for a PostgreSQL
 * repository (see product spec Section 7 — Prisma or a hand-rolled query
 * layer both work fine) once this moves past prototyping. Kept deliberately
 * dumb so the route logic below is the thing under test, not a database.
 */

import { randomUUID } from "node:crypto";

const inspections = new Map<string, any>();

export const inspectionStore = {
  create(data: any) {
    const id = randomUUID();
    const record = { id, status: "draft", createdAt: new Date().toISOString(), ...data };
    inspections.set(id, record);
    return record;
  },
  get(id: string) {
    return inspections.get(id) ?? null;
  },
  list() {
    return Array.from(inspections.values());
  },
  update(id: string, patch: any) {
    const existing = inspections.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch };
    inspections.set(id, updated);
    return updated;
  },
};
