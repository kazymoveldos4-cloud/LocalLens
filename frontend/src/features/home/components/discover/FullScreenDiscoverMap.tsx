import { lazy, Suspense, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { kk } from "../../../../shared/i18n";
import type { Destination } from "../../../../shared/data/destinations";
const MapCanvas = lazy(() => import("./DiscoverMap"));
export function FullScreenDiscoverMap({
  items,
  active,
  onSelect,
  onDetails,
  onClose,
}: {
  items: Destination[];
  active: Destination | null;
  onSelect: (d: Destination, keyboard?: boolean) => void;
  onDetails: (d: Destination) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      before?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="discover-full-map"
      aria-labelledby="discover-full-title"
      onCancel={onClose}
    >
      <header>
        <h2 id="discover-full-title">{kk.mapFirst.fullscreenTitle}</h2>
        <button aria-label={kk.mapFirst.closeFull} onClick={onClose}>
          <X size={22} />
        </button>
      </header>
      <div>
        <Suspense fallback={<p role="status">{kk.mapFirst.loading}</p>}>
          <MapCanvas
            items={items}
            active={active}
            onSelect={onSelect}
            onDetails={onDetails}
          />
        </Suspense>
      </div>
    </dialog>
  );
}
