import { useEffect, useRef } from "react";
import { X, ArrowUpRight } from "lucide-react";
import { kk } from "../i18n";
import { photoPath, photoSource, type Destination } from "../data/destinations";
export function DestinationDialog({
  destination,
  onClose,
}: {
  destination: Destination | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!destination || !dialog) return;
    const before = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      before?.focus();
    };
  }, [destination]);
  if (!destination) return null;
  const copy = kk.discovery.destinations[destination.id];
  return (
    <dialog
      className="destination-dialog"
      ref={ref}
      aria-labelledby="destination-title"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-photo">
        <img src={photoPath(destination)} alt={copy.alt} />
        <button
          className="dialog-close"
          aria-label={kk.discovery.close}
          onClick={onClose}
          autoFocus
        >
          <X size={21} />
        </button>
      </div>
      <div className="dialog-body">
        <span className="eyebrow">{copy.country}</span>
        <h2 id="destination-title">{copy.city}</h2>
        <p>{copy.description}</p>
        <a
          className="button primary"
          href={destination.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          {kk.discovery.source}
          <ArrowUpRight size={16} />
        </a>
        <p className="dialog-notice">{kk.discovery.notice}</p>
        <div className="dialog-credits">
          <a
            href={photoSource(destination)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {kk.discovery.photo}
          </a>
          <a
            href="https://www.pexels.com/license/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {kk.discovery.license}
          </a>
        </div>
      </div>
    </dialog>
  );
}
