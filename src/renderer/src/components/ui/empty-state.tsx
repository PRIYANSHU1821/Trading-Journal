import { Button } from "@/components/ui/button";

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed bg-card p-8 text-center">
      <div className="mx-auto mb-4 h-24 w-24 rounded-full bg-muted/50 p-5">
        <svg viewBox="0 0 120 120" className="h-full w-full text-primary" fill="none" stroke="currentColor" strokeWidth="4">
          <path d="M16 82h88" />
          <path d="M20 66l22-18 18 10 18-20 22 16" />
          <circle cx="78" cy="38" r="5" />
        </svg>
      </div>
      <h3 className="text-xl font-bold">{title}</h3>
      <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">{description}</p>
      {actionLabel && onAction ? (
        <div className="mt-4">
          <Button onClick={onAction}>{actionLabel}</Button>
        </div>
      ) : null}
    </div>
  );
}
