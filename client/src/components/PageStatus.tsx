import { Link } from 'react-router';
import type { Load } from '../hooks/useLoad';
import { FormError } from './FormError';

/** The whole page while its data loads, or when it could not load. */
export function PageStatus({ load }: { load: Exclude<Load<unknown>, { status: 'ready' }> }) {
  return (
    <div className="page">
      <Link to="/" className="back-link">
        לכל המבחנים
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
