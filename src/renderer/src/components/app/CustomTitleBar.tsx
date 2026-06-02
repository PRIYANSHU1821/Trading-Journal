import { Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

export function CustomTitleBar() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let mounted = true;
    void window.tradelog.isWindowMaximized().then((value) => {
      if (mounted) setMaximized(value);
    });
    const unsubscribe = window.tradelog.onWindowMaximizedChange((value) => setMaximized(value));
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  return (
    <header className="hidden h-10 select-none items-center justify-between border-b bg-card/95 pl-3 pr-1 backdrop-blur lg:flex" style={{ WebkitAppRegion: "drag" } as CSSProperties}>
      <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-muted-foreground">
        <img
          src="/branding-logo.png"
          alt="Trading Journal logo"
          className="h-5 w-5 rounded object-cover"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
        <span>Trading Journal</span>
      </div>
      <div className="flex items-center gap-1" style={{ WebkitAppRegion: "no-drag" } as CSSProperties}>
        <WinButton label="Minimize" onClick={() => void window.tradelog.windowMinimize()}>
          <Minus className="h-3.5 w-3.5" />
        </WinButton>
        <WinButton label="Maximize" onClick={() => void window.tradelog.windowToggleMaximize()}>
          <Square className={maximized ? "h-3 w-3 rotate-45" : "h-3 w-3"} />
        </WinButton>
        <WinButton label="Close" danger onClick={() => void window.tradelog.windowClose()}>
          <X className="h-3.5 w-3.5" />
        </WinButton>
      </div>
    </header>
  );
}

function WinButton({
  label,
  children,
  onClick,
  danger
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      className={[
        "inline-flex h-7 w-10 items-center justify-center rounded transition",
        danger ? "hover:bg-red-500 hover:text-white" : "hover:bg-muted"
      ].join(" ")}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
