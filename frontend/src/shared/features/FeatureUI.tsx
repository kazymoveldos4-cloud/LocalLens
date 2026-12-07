import { useEffect, useRef, type ReactNode } from "react";
import { ArrowUpRight, Heart, X, MapPin } from "lucide-react";
import { kk, format } from "../i18n";
import { type MapPoint, type EventId } from "./data";
import { togglePlace, toggleEvent, useLibrary } from "./library";
import "./features.css";
import { useCloud, refreshCloud } from "../../lib/cloud";
import { CloudSaveButton } from "./CloudSaveButton";
import photos from "../data/catalogPhotos.json";
type PhotoCredit = {
  image: string;
  artist: string;
  license: string;
  license_url: string;
  source_url: string;
};
function creditFor(image?: string): PhotoCredit | undefined {
  return Object.values(photos).find((p) => p.image === image);
}
export function FeaturePage({
  title,
  subtitle,
  children,
  actions,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const state = useLibrary();
  const cloud = useCloud();
  return (
    <div className="feature-view">
      <header className="feature-heading">
        <div>
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {actions}
      </header>
      {state.error && (
        <p className="feature-error" role="alert">
          {state.error === "invalid"
            ? kk.featurePages.storageInvalid
            : kk.featurePages.storageError}
        </p>
      )}
      {cloud.error && (
        <p className="feature-error" role="alert">
          {cloud.error}
          <button
            className="feature-text-button"
            onClick={() => void refreshCloud()}
          >
            {kk.account.retry}
          </button>
        </p>
      )}
      {children}
    </div>
  );
}
export function EmptyState({
  title = kk.featurePages.noResults,
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="feature-empty" role="status">
      <MapPin size={25} />
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}
export function DeviceNotice() {
  return <p className="feature-device-note">{kk.featurePages.deviceOnly}</p>;
}
export function SaveButton({
  point,
  eventId,
  label,
  deviceOnly = false,
}: {
  point?: MapPoint;
  eventId?: EventId;
  label?: string;
  deviceOnly?: boolean;
}) {
  const { data } = useLibrary();
  if (point?.id.startsWith("place:") && !deviceOnly)
    return <CloudSaveButton id={point.id.slice(6)} />;
  const saved = point
    ? data.places.some((p) => p.id === point.id)
    : eventId
      ? data.events.includes(eventId)
      : false;
  return (
    <button
      type="button"
      className={"feature-save " + (saved ? "saved" : "")}
      aria-pressed={saved}
      aria-label={
        saved ? kk.featurePages.unsave : (label ?? kk.featurePages.save)
      }
      title={saved ? kk.featurePages.unsave : (label ?? kk.featurePages.save)}
      onClick={() =>
        point ? togglePlace(point) : eventId ? toggleEvent(eventId) : undefined
      }
    >
      <Heart size={17} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
export function PointCard({
  point,
  onSelect,
  onDetails,
  active = false,
  deviceOnly = false,
}: {
  point: MapPoint;
  onSelect: (p: MapPoint, keyboard: boolean) => void;
  onDetails: (p: MapPoint) => void;
  active?: boolean;
  deviceOnly?: boolean;
}) {
  return (
    <article className={"feature-point-card " + (active ? "active" : "")}>
      <button
        className="feature-point-select"
        onClick={(e) => onSelect(point, e.detail === 0)}
        aria-pressed={active}
        aria-label={format(kk.featurePages.select, { name: point.label })}
      >
        {point.image ? (
          <img
            src={point.image}
            alt={point.label}
            title={
              creditFor(point.image)
                ? `${creditFor(point.image)!.artist} · ${creditFor(point.image)!.license}`
                : undefined
            }
            loading="lazy"
            width={600}
            height={450}
          />
        ) : (
          <span className="feature-point-placeholder">
            <MapPin size={30} />
          </span>
        )}
        <span>
          <strong>{point.label}</strong>
          <small>{point.country}</small>
        </span>
      </button>
      <SaveButton point={point} deviceOnly={deviceOnly} />
      <button
        className="feature-point-details"
        onClick={() => onDetails(point)}
        aria-label={format(kk.featurePages.open, { name: point.label })}
      >
        <ArrowUpRight size={17} />
      </button>
    </article>
  );
}
export function DetailDialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog?.showModal();
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      before?.focus();
    };
  }, []);
  return (
    <dialog
      className="feature-dialog"
      ref={ref}
      aria-label={title}
      onCancel={onClose}
    >
      <header>
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label={kk.featurePages.close}
          onClick={onClose}
        >
          <X size={21} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function PointDetails({
  point,
  onClose,
  deviceOnly = false,
}: {
  point: MapPoint | null;
  deviceOnly?: boolean;
  onClose: () => void;
}) {
  if (!point) return null;
  return (
    <DetailDialog title={point.label} onClose={onClose}>
      <div className="feature-detail-body">
        {point.image && (
          <img
            className="feature-detail-image"
            src={point.image}
            alt={point.label}
          />
        )}
        <span className="feature-muted">{point.country}</span>
        {point.description && <p>{point.description}</p>}
        {creditFor(point.image) && (
          <p className="feature-source">
            {creditFor(point.image)!.artist}
            <span aria-hidden="true"> · </span>
            <a
              href={creditFor(point.image)!.source_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {kk.featurePages.photoSource}
            </a>
            <span aria-hidden="true"> · </span>
            <a
              href={creditFor(point.image)!.license_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {creditFor(point.image)!.license}
            </a>
            <br />
            {kk.catalog.photoChanges}
          </p>
        )}
        <div className="feature-detail-actions">
          <SaveButton point={point} deviceOnly={deviceOnly} />
          {point.source && (
            <a
              className="button primary"
              href={point.source}
              target="_blank"
              rel="noopener noreferrer"
            >
              {point.source.startsWith("https://www.wikidata.org/wiki/")
                ? kk.catalog.source
                : kk.featurePages.source}
              <ArrowUpRight size={16} />
            </a>
          )}
        </div>
        {point.id.startsWith("place:") && !deviceOnly ? (
          <p className="feature-device-note">{kk.account.savedCloud}</p>
        ) : (
          <DeviceNotice />
        )}
        {point.coordinateSource && (
          <a
            className="feature-source"
            href={point.coordinateSource}
            target="_blank"
            rel="noopener noreferrer"
          >
            {kk.featurePages.coordinateSource}
          </a>
        )}
      </div>
    </DetailDialog>
  );
}
