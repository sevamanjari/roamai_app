import type { ReactNode } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";

export function LoadingState({ message = "Loading operational data..." }: { message?: string }) {
  return (
    <div className="card-surface flex min-h-[220px] flex-col items-center justify-center gap-3 p-8 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-[#0D9488]" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card-surface flex min-h-[200px] flex-col items-center justify-center gap-3 border-rose-200 p-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <AlertCircle className="h-5 w-5" />
      </div>
      <div>
        <h3 className="text-sm font-semibold text-[#17212A]">{title}</h3>
        <p className="mt-1 max-w-md text-xs text-slate-600">{message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F3D56] hover:bg-slate-50"
        >
          Retry Request
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card-surface flex min-h-[180px] flex-col items-center justify-center gap-2.5 p-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#17212A]">{title}</h3>
      <p className="max-w-md text-xs text-slate-500">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
