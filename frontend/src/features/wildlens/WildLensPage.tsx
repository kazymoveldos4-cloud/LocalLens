import { useEffect, useMemo, useRef, useState } from "react";
import { UploadCloud, ImagePlus, X, ScanEye, LoaderCircle } from "lucide-react";
import { kk, userError, format } from "../../shared/i18n";
import { aiRequest, type WildResult } from "../../lib/ai";
import { AIConsent } from "../../shared/components/AiControls";
import { fromPlace, type MapPoint } from "../../shared/features/data";
import {
  FeaturePage,
  EmptyState,
  SaveButton,
  PointDetails,
} from "../../shared/features/FeatureUI";
import { PointMap } from "../../shared/features/PointMap";
import { useService } from "../../shared/features/useService";
import { ServicePanel } from "../../shared/features/ServicePanel";
import { detectImageType, MAX_IMAGE_BYTES } from "./imageValidation";
export function WildLensPage() {
  const service = useService();
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [drag, setDrag] = useState(false),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<WildResult | null>(null),
    [active, setActive] = useState<string>(),
    [details, setDetails] = useState<MapPoint | null>(null);
  const input = useRef<HTMLInputElement>(null),
    generation = useRef(0),
    pending = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function accept(files: FileList | null) {
    if (pending.current) return;
    const version = ++generation.current;
    setFile(null);
    setResult(null);
    setError("");
    setConsent(false);
    if (!files?.length) return;
    if (files.length !== 1) {
      setError(kk.featurePages.oneImage);
      return;
    }
    const candidate = files[0];
    if (candidate.size > MAX_IMAGE_BYTES) {
      setError(kk.errors.tooLarge);
      return;
    }
    try {
      const mime = detectImageType(
        new Uint8Array(await candidate.slice(0, 12).arrayBuffer()),
      );
      if (!mounted.current || version !== generation.current) return;
      if (!mime || (candidate.type && candidate.type !== mime)) {
        setError(kk.errors.format);
        return;
      }
      setFile(
        candidate.type
          ? candidate
          : new File([candidate], candidate.name, { type: mime }),
      );
    } catch {
      if (mounted.current && version === generation.current)
        setError(kk.errors.format);
    }
  }
  const points = useMemo(
    () =>
      !result?.identified || result.privacy_sensitive
        ? []
        : (result?.matches ?? [])
            .map((m) => fromPlace(m.place))
            .filter((p): p is MapPoint => p !== null),
    [result],
  );
  async function analyze() {
    if (!file || !consent || !service.ready || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    const version = generation.current;
    try {
      const response = await aiRequest<WildResult>(
        "wildlens/analyze",
        file,
        consent,
      );
      if (mounted.current && version === generation.current) {
        setResult(response);
        setActive(
          response.privacy_sensitive
            ? undefined
            : response.matches[0]?.place.id,
        );
      }
    } catch (e) {
      if (mounted.current) setError(userError(e));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <FeaturePage
      title={kk.brand.wildlens}
      subtitle={kk.featurePages.wildSubtitle}
    >
      <ServicePanel service={service} />
      <div className="feature-wild-layout">
        <section className="feature-upload-panel">
          <div
            className={"feature-dropzone " + (drag ? "dragging" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDrag(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setDrag(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void accept(e.dataTransfer.files);
            }}
          >
            {preview ? (
              <div className="feature-image-preview">
                <img src={preview} alt={kk.featurePages.preview} />
                <button
                  className="icon-button"
                  disabled={busy}
                  aria-label={kk.featurePages.removeImage}
                  onClick={() => {
                    generation.current++;
                    setFile(null);
                    setResult(null);
                    setError("");
                    setConsent(false);
                    if (input.current) input.current.value = "";
                  }}
                >
                  <X size={19} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="feature-drop-button"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <UploadCloud size={39} />
                <strong>{kk.featurePages.dropTitle}</strong>
                <span>{kk.featurePages.dropSubtitle}</span>
                <small>{kk.featurePages.fileLimits}</small>
              </button>
            )}
            <input
              ref={input}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={kk.featurePages.chooseImage}
              disabled={busy}
              onChange={(e) => void accept(e.target.files)}
            />
          </div>
          {file && (
            <div className="feature-file-row">
              <span>{file.name}</span>
              <button
                className="feature-text-button"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <ImagePlus size={16} />
                {kk.featurePages.chooseImage}
              </button>
            </div>
          )}
          <AIConsent value={consent} onChange={setConsent} image />
          <button
            className="button primary feature-analyze"
            disabled={!file || !consent || !service.ready || busy}
            onClick={() => void analyze()}
          >
            {busy ? (
              <LoaderCircle className="feature-spin" size={18} />
            ) : (
              <ScanEye size={18} />
            )}
            {busy ? kk.featurePages.analyzing : kk.featurePages.analyze}
          </button>
          {error && (
            <p className="feature-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <section className="feature-wild-results" aria-live="polite">
          {result ? (
            <>
              <h2>
                {result.identified && !result.privacy_sensitive
                  ? kk.featurePages.possible
                  : kk.featurePages.noMatch}
              </h2>
              {result.privacy_sensitive ? (
                <p className="feature-notice">{kk.featurePages.privacy}</p>
              ) : points.length ? (
                <div className="feature-match-list">
                  {points.map((point) => {
                    const match = result.matches.find(
                      (m) => m.place.id === point.id,
                    )!;
                    return (
                      <article
                        key={point.id}
                        className={active === point.id ? "active" : ""}
                      >
                        <button onClick={() => setActive(point.id)}>
                          <strong>{point.label}</strong>
                          {match.visual_cues.length > 0 && (
                            <small>
                              {format(kk.featurePages.confidence, {
                                level:
                                  kk.featurePages.confidenceLevels[
                                    match.confidence
                                  ],
                              })}
                            </small>
                          )}
                        </button>
                        {match.visual_cues.length > 0 && (
                          <ul aria-label={kk.featurePages.cues}>
                            {match.visual_cues.map((cue, index) => (
                              <li key={index}>{cue}</li>
                            ))}
                          </ul>
                        )}
                        <div className="feature-card-actions">
                          <button
                            className="feature-text-button"
                            onClick={() => setDetails(point)}
                          >
                            {kk.featurePages.details}
                          </button>
                          <SaveButton point={point} />
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState title={kk.featurePages.noMatch} />
              )}
              <small className="feature-muted">{kk.wildlens.notice}</small>
            </>
          ) : (
            <EmptyState
              title={
                busy ? kk.featurePages.analyzing : kk.featurePages.wildEmpty
              }
            />
          )}
        </section>
      </div>
      {points.length > 0 && (
        <section className="feature-result-map">
          <PointMap
            points={points}
            activeId={active}
            onSelect={(p) => setActive(p.id)}
            onDetails={setDetails}
          />
        </section>
      )}
      <PointDetails point={details} onClose={() => setDetails(null)} />
    </FeaturePage>
  );
}
