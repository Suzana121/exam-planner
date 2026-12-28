import { Link } from 'react-router';
import type { Load } from '../hooks/useLoad';
import { FormError } from './FormError';

/**
 * The whole page while its data loads, or when it could not load. The back link goes to the
 * exams unless the page belongs elsewhere (the classrooms).
 */
export function PageStatus({
  load,
  backTo = '/',
  backLabel = 'לכל המבחנים',
}: {
  load: Exclude<Load<unknown>, { status: 'ready' }>;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <div className="page">
      <Link to={backTo} className="back-link">
        {backLabel}
      </Link>
      {load.status === 'error' ? (
        <FormError message={load.error} />
      ) : (
        <p className="lede" aria-busy="true">
          טוענים…
        </p>
      )}
    </div>
  );
}
