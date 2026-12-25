import type { ExamSource } from '../api/exams';
import { sourcePrefix } from './assignments';

/** A quiet chip on a shared exam: whose material it is, and whether it came through a class. */
export function SourceChip({ from }: { from: ExamSource }) {
  return (
    <span className="chip source-chip" data-tone="quiet">
      {sourcePrefix(from)}&nbsp;<bdi>{from.teacherName}</bdi>
    </span>
  );
}
