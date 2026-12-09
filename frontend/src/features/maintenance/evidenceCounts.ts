import type { EvidenceStage, WorkOrderEvidence } from '../../types/domain';

/** Uploaded photos per stage (C-15). */
export function evidenceCounts(evidences: Pick<WorkOrderEvidence, 'stage'>[]): Record<EvidenceStage, number> {
  return {
    BEFORE: evidences.filter((ev) => ev.stage === 'BEFORE').length,
    AFTER: evidences.filter((ev) => ev.stage === 'AFTER').length,
  };
}

/** The technician may request review only with start and end photos. */
export function hasStartAndEndPhotos(evidences: Pick<WorkOrderEvidence, 'stage'>[]): boolean {
  const counts = evidenceCounts(evidences);
  return counts.BEFORE > 0 && counts.AFTER > 0;
}
