import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const symbols = {
  reset: <path d="M3 4v6h6M3.6 10a8.5 8.5 0 1 1 .6 6" />,
  arrow: <path d="M3 12h17m-7-7 7 7-7 7" />,
  close: <path d="m5 5 14 14M5 19 19 5" />,
  play: <path fill="currentColor" d="M6 4v16l13-8z" />,
  pause: <path strokeWidth="5" d="M7.5 3v18m9-18v18" />,
  menu: <path d="M2 8h20M2 16h20" />,
  rules: <path d="M2 7h4m4 0h12M2 17h12m4 0h4M6 4h4v6H6zm8 10h4v6h-4z" />,
  trace: <path d="M2 5h4m3 0h13M2 12h4m3 0h13M2 19h4m3 0h13" />,
  next: <path d="m8 4 8 8-8 8" />,
};

export function Icon({ name }: { name: keyof typeof symbols }) {
  return (
    <svg
      className="symbol"
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
    >
      {symbols[name]}
    </svg>
  );
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="4" y="1" width="24" height="30" rx="12" fill="#2B3FD6" />
      <circle cx="11" cy="13" r="5.2" fill="#FFFDFB" />
      <circle cx="21.5" cy="13" r="5.2" fill="#FFFDFB" />
      <circle cx="12.5" cy="14" r="2.5" fill="#17153B" />
      <circle cx="23" cy="14" r="2.5" fill="#17153B" />
    </svg>
  );
}

// Shared by page failures and empty panels. Keep the recovery key outside
// the announcement so a status change never reads out all the controls.
export function Readout({
  title,
  children,
  action,
  page,
  error,
  id,
}: {
  title: string;
  children?: ReactNode;
  action: ReactNode;
  page?: boolean;
  error?: boolean;
  id?: string;
}) {
  const Title = page ? "h1" : "h2";
  return (
    <div className={`readout${error ? " fault" : ""}`}>
      <div className="readout-screen" id={id} role={error ? "alert" : "status"}>
        <Title tabIndex={page ? -1 : undefined}>
          {error && <span aria-hidden="true">× </span>}
          {title}
        </Title>
        {children}
      </div>
      <div className="readout-keys">{action}</div>
    </div>
  );
}

export function Sheet({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);
  const hasFooter = !!footer;
  const id = useId();
  const dismiss = useEffectEvent(onClose);
  useLayoutEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement;
    const url = location.href;
    // Keep Back local to the sheet. A link out replaces this extra history
    // entry, so returning from a run doesn't leave an invisible extra step.
    if (history.state?.benchSheet !== id) history.pushState({ ...history.state, benchSheet: id }, "");
    const back = () => {
      if (history.state?.benchSheet !== id) dismiss();
    };
    window.addEventListener("popstate", back);
    el.showModal();
    return () => {
      window.removeEventListener("popstate", back);
      el.close();
      if (opener instanceof HTMLElement && opener.isConnected && location.href === url) opener.focus({ preventScroll: true });
      // A Strict Mode effect cleanup can leave the same dialog mounted.
      queueMicrotask(() => {
        if (!el.isConnected && location.href === url && history.state?.benchSheet === id) history.back();
      });
    };
  }, [id]);

  useLayoutEffect(() => {
    if (!hasFooter) return;
    const scroller = body.current!;
    const update = () => setHasMore(scroller.scrollHeight - scroller.scrollTop > scroller.clientHeight + 2);
    const observer = new ResizeObserver(update);
    observer.observe(scroller);
    observer.observe(scroller.firstElementChild!);
    scroller.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      scroller.removeEventListener("scroll", update);
    };
  }, [hasFooter]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
        const link = e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[href^="#/"]');
        if (link && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          // The address we are already at changes nothing, so the sheet has to go by itself.
          if (decodeURIComponent(link.hash) === decodeURIComponent(location.hash)) onClose();
          else location.replace(link.href);
        }
      }}
    >
      <div className="sheet-frame">
        <header>
          <h2 id="sheet-title">{title}</h2>
          {hasMore && (
            <button
              className="scroll-cue"
              onClick={() => {
                const scroller = body.current!;
                scroller.focus({ preventScroll: true });
                scroller.scrollBy({ top: scroller.clientHeight * 0.8 });
              }}
            >
              More ↓
            </button>
          )}
          <button className="plain" aria-label="Close" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div ref={body} className="sheet-body" role="region" aria-label={title} tabIndex={0}>
          {children}
        </div>
        {footer && <footer className="sheet-footer">{footer}</footer>}
      </div>
    </dialog>
  );
}
