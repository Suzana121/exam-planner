/**
 * The form's error line. Always rendered, so screen readers announce a message when it appears.
 * `id` lets a field or group point at it with `aria-describedby`.
 */
export function FormError({ message, id }: { message: string | null; id?: string }) {
  return (
    <p id={id} className="form-error" role="alert">
      {message}
    </p>
  );
}
