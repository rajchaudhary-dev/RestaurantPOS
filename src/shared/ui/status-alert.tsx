import { CheckCircleIcon, ErrorIcon } from "./icons";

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
        <div role="alert" className="rp-alert rp-alert-error">
          <ErrorIcon size={18} />
          <span>{error}</span>
        </div>
      ) : null}
      {success ? (
        <div role="status" className="rp-alert rp-alert-success">
          <CheckCircleIcon size={18} />
          <span>{success}</span>
        </div>
      ) : null}
    </>
  );
}
