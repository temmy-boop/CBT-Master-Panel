/**
 * Single switch for the prepared (unapplied) Stage 1 migration/status surface.
 *
 * Keep false while Stage 0 is NO-GO: no proven PITR/physical restore point,
 * no restored staging project for smoke/QA, migration-history parity unresolved
 * and no written production apply approval. See docs/stage1-go-no-go-checklist.md.
 *
 * Flip to true only after all GO gates pass and the operator signs off; this
 * restores the read-only /admin/migration page and its navigation entries.
 */
export const STAGE0_APPROVED = false;
