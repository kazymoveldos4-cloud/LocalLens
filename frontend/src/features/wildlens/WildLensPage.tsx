import { useEffect, useRef, useState } from "react";
import { UploadCloud, X, ScanEye, LoaderCircle } from "lucide-react";
import { kk, LOCALE, userError } from "../../shared/i18n";
import { AIConsent } from "../../shared/components/AiControls";
import { FeaturePage, EmptyState } from "../../shared/features/FeatureUI";
import { AccountRequired } from "../../shared/features/AccountRequired";
import { getAuth, useAuth } from "../../lib/auth";
import { apiBaseUrl } from "../../lib/api";
import {
  analyzeImage,
  wildHistory,
  openSearch,
  deleteSearch,
  manualSearch,
  type WildSearch,
  type HistoryItem,
} from "../../lib/wildlens";
import type { CatalogPlace } from "../../lib/catalog";
import { detectImageType, MAX_IMAGE_BYTES } from "./imageValidation";
import { WildLensResults } from "./WildLensResults";
import "./wildlens.css";
const w = kk.wildlens5;
export function WildLensPage() {
  const auth = useAuth(),
    owner = auth.session?.user.id;
  return (
    <FeaturePage title={kk.brand.wildlens} subtitle={w.subtitle}>
      {owner ? <Workspace key={owner} owner={owner} /> : <AccountRequired />}
    </FeaturePage>
  );
}
function Workspace({ owner }: { owner: string }) {
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [hint, setHint] = useState(""),
    [drag, setDrag] = useState(false),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [configured, setConfigured] = useState(false),
    [result, setResult] = useState<WildSearch | null>(null),
    [manual, setManual] = useState<CatalogPlace[] | null>(null),
    [history, setHistory] = useState<HistoryItem[]>([]),
    [historyError, setHistoryError] = useState(""),
    [historyBusy, setHistoryBusy] = useState(false),
    [hasMore, setHasMore] = useState(false);
  const input = useRef<HTMLInputElement>(null),
    controller = useRef<AbortController | null>(null),
    historyControl = useRef<AbortController | null>(null),
    revision = useRef(0),
    mounted = useRef(true),
    pending = useRef(false);
  function live() {
    return mounted.current && getAuth().session?.user.id === owner;
  }
  async function loadHistory(offset = 0) {
    historyControl.current?.abort();
    const c = new AbortController();
    historyControl.current = c;
    setHistoryBusy(true);
    setHistoryError("");
    try {
      const rows = await wildHistory(c.signal, offset);
      if (live() && !c.signal.aborted) {
        setHistory((old) =>
          offset
            ? [...old, ...rows.filter((r) => !old.some((x) => x.id === r.id))]
            : rows,
        );
        setHasMore(rows.length === 30);
      }
    } catch (e) {
      if (live() && !c.signal.aborted) setHistoryError(userError(e));
    } finally {
      if (live() && !c.signal.aborted) setHistoryBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    const c = new AbortController();
    void fetch(apiBaseUrl + "/api/wildlens/status", { signal: c.signal })
      .then((r) => r.json())
      .then((s) => {
        if (live() && !c.signal.aborted) setConfigured(s.configured === true);
      })
      .catch(() => {});
    void loadHistory();
    return () => {
      mounted.current = false;
      revision.current++;
      controller.current?.abort();
      historyControl.current?.abort();
      c.abort();
    };
    // Workspace is keyed by account. Every task is invalidated on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  function clear() {
    revision.current++;
    setFile(null);
    setResult(null);
    setManual(null);
    setConsent(false);
    setError("");
    if (input.current) input.current.value = "";
  }
  async function accept(files: File[]) {
    if (pending.current) return;
    clear();
    const v = revision.current;
    if (files.length !== 1) {
      setError(kk.featurePages.oneImage);
      return;
    }
    const candidate = files[0];
    if (!candidate.size) {
      setError(w.fileError);
      return;
    }
    if (candidate.size > MAX_IMAGE_BYTES) {
      setError(w.large);
      return;
    }
    try {
      const mime = detectImageType(
        new Uint8Array(await candidate.slice(0, 12).arrayBuffer()),
      );
      if (!live() || v !== revision.current) return;
      if (!mime || (candidate.type && mime !== candidate.type)) {
        setError(w.fileError);
        return;
      }
      setFile(new File([candidate], candidate.name, { type: mime }));
    } catch {
      if (live() && v === revision.current) setError(w.fileError);
    }
  }
  async function run(
    kind: "analyze" | "manual" | "open" | "delete",
    id?: string,
  ) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const c = new AbortController();
    controller.current = c;
    const deadline = setTimeout(() => c.abort(), 75000);
    try {
      if (kind === "analyze" && file) {
        setResult(null);
        setManual(null);
        const r = await analyzeImage(file, hint, consent, c.signal);
        if (live() && !c.signal.aborted) {
          setResult(r);
          void loadHistory();
        }
      } else if (kind === "manual") {
        const rows = await manualSearch(hint, c.signal);
        if (live() && !c.signal.aborted) {
          setManual(rows);
          setResult(null);
        }
      } else if (kind === "open" && id) {
        const r = await openSearch(id, c.signal);
        if (live() && !c.signal.aborted) {
          setResult(r);
          setManual(null);
        }
      } else if (kind === "delete" && id) {
        await deleteSearch(id, c.signal);
        if (live() && !c.signal.aborted) {
          if (result?.id === id) setResult(null);
          void loadHistory();
        }
      }
    } catch (e) {
      if (live()) setError(c.signal.aborted ? w.cancelled : userError(e));
    } finally {
      clearTimeout(deadline);
      pending.current = false;
      if (live()) setBusy(false);
    }
  }
  return (
    <div className="wildlens-workspace">
      {!configured && (
        <p className="feature-notice" role="status">
          {w.unavailable}
        </p>
      )}
      <div className="feature-wild-layout">
        <section className="feature-upload-panel">
          <div
            className={"feature-dropzone " + (drag ? "dragging" : "")}
            tabIndex={0}
            aria-label={kk.featurePages.chooseImage}
            onPaste={(e) => {
              const images = Array.from(e.clipboardData.files);
              if (images.length) {
                e.preventDefault();
                void accept(images);
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void accept(Array.from(e.dataTransfer.files));
            }}
          >
            {preview ? (
              <div className="feature-image-preview">
                <img src={preview} alt={kk.featurePages.preview} />
                <button
                  className="icon-button"
                  disabled={busy}
                  aria-label={kk.featurePages.removeImage}
                  onClick={clear}
                >
                  <X size={19} />
                </button>
              </div>
            ) : (
              <button
                className="feature-drop-button"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <UploadCloud size={39} />
                <strong>{kk.featurePages.dropTitle}</strong>
                <span>{kk.featurePages.dropSubtitle}</span>
                <small>{w.limits}</small>
              </button>
            )}
            <input
              ref={input}
              className="visually-hidden"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label={kk.featurePages.chooseImage}
              disabled={busy}
              onChange={(e) => void accept(Array.from(e.target.files ?? []))}
            />
          </div>
          <small>{w.paste}</small>
          {file && (
            <div className="feature-file-row">
              <span>{file.name}</span>
              <button
                className="feature-text-button"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                {kk.featurePages.chooseImage}
              </button>
            </div>
          )}
          <label className="wildlens-hint">
            {w.hint}
            <textarea
              maxLength={500}
              value={hint}
              disabled={busy}
              placeholder={w.hintPlaceholder}
              onChange={(e) => setHint(e.target.value)}
            />
          </label>
          <AIConsent value={consent} onChange={setConsent} image />
          <button
            className="button primary feature-analyze"
            disabled={!file || !consent || busy || !configured}
            onClick={() => void run("analyze")}
          >
            {busy ? (
              <LoaderCircle className="feature-spin" size={18} />
            ) : (
              <ScanEye size={18} />
            )}
            {busy
              ? kk.featurePages.analyzing
              : error
                ? w.retry
                : kk.featurePages.analyze}
          </button>
          {busy && (
            <button
              className="button secondary"
              onClick={() => controller.current?.abort()}
            >
              {w.cancel}
            </button>
          )}
          <button
            className="feature-text-button"
            disabled={hint.trim().length < 2 || busy}
            onClick={() => void run("manual")}
          >
            {w.manual}
          </button>
          {error && (
            <p className="feature-error" role="alert">
              {error}
            </p>
          )}
        </section>
        <section
          className="feature-wild-results"
          aria-live="polite"
          aria-busy={busy}
        >
          {result || manual !== null ? (
            <WildLensResults
              key={result?.id ?? "manual"}
              result={result}
              manual={manual}
            />
          ) : (
            <EmptyState
              title={
                busy ? kk.featurePages.analyzing : kk.featurePages.wildEmpty
              }
            />
          )}
        </section>
      </div>
      <section className="wildlens-history">
        <h2>{w.history}</h2>
        <button
          className="feature-text-button"
          disabled={historyBusy || busy}
          onClick={() => void loadHistory()}
        >
          {w.loadHistory}
        </button>
        {historyError && (
          <p role="alert" className="feature-error">
            {historyError}
          </p>
        )}
        {historyBusy && <p role="status">{w.loading}</p>}
        {!historyBusy && !historyError && !history.length && (
          <p>{w.emptyHistory}</p>
        )}
        <ul>
          {history.map((h) => (
            <li key={h.id}>
              <time dateTime={h.created_at}>
                {new Intl.DateTimeFormat(LOCALE, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(h.created_at))}
              </time>
              <span>{h.status === "unknown" ? w.unknown : w.completed}</span>
              <button
                className="feature-text-button"
                disabled={busy}
                onClick={() => void run("open", h.id)}
              >
                {w.open}
              </button>
              <button
                className="feature-text-button"
                disabled={busy}
                onClick={() => void run("delete", h.id)}
              >
                {w.delete}
              </button>
            </li>
          ))}
        </ul>
        {hasMore && (
          <button
            className="feature-text-button"
            disabled={busy || historyBusy}
            onClick={() => void loadHistory(history.length)}
          >
            {w.more}
          </button>
        )}
      </section>
    </div>
  );
}
