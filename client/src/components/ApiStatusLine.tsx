import { useEffect, useState } from 'react';
import { fetchApiStatus, type ApiStatus } from '../api/health';

const messages: Record<ApiStatus, string> = {
  checking: 'בודק חיבור לשרת…',
  up: 'השרת ומסד הנתונים מחוברים.',
  'db-down': 'השרת פועל, אבל מסד הנתונים לא זמין. הריצו npm run db:up.',
  offline: 'השרת לא זמין. הריצו npm run dev בתיקיית הפרויקט.',
};

export function ApiStatusLine() {
  const [status, setStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetchApiStatus(controller.signal).then((next) => {
      if (!controller.signal.aborted) setStatus(next);
    });
    return () => controller.abort();
  }, []);

  return (
    <p className="status" data-status={status} role="status">
      {messages[status]}
    </p>
  );
}
