export function StatusAlert({
  error,
  success,
}: {
  error?: string | null;
  success?: string | null;
}) {
  return (
    <>
      {error ? (
        <p role="alert" className="rp-alert rp-alert-error">
          {error}
        </p>
      ) : null}
      {success ? (
        <p role="status" className="rp-alert rp-alert-success">
          {success}
        </p>
      ) : null}
    </>
  );
}
