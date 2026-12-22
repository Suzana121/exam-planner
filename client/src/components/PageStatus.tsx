import { Link } from 'react-router';
import type { Load } from '../hooks/useLoad';
import { FormError } from './FormError';
import { Masthead } from './Masthead';

/** The whole page while its data loads, or when it could not load. */
export function PageStatus({ load }: { load: Exclude<Load<unknown>, { status: 'ready' }> }) {
  return (
    <main className="page">
      <Masthead>
        <Link to="/" className="link">
          לכל המבחנים
        </Link>
      </Masthead>
      <section className="form-page">
        {load.status === 'error' ? (
          <FormError message={load.error} />
        ) : (
          <p className="lede">טוענים…</p>
        )}
      </section>
    </main>
  );
}
