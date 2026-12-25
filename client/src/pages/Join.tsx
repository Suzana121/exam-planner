import { Navigate, useSearchParams } from 'react-router';
import { classroomsPath } from '../lib/paths';

/**
 * /join?code=: the link a teacher shares. It sits behind RequireSession, so a visitor signs in
 * (or signs up) first and comes back here; then the classrooms screen opens with the code
 * filled in, and nothing is joined until the learner presses "הצטרפות". The code is cleaned
 * there (`codeFromLink`), once.
 */
export function Join() {
  const [params] = useSearchParams();
  return <Navigate to={classroomsPath({ code: params.get('code') })} replace />;
}
