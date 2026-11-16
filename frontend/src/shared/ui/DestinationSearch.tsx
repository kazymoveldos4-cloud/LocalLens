import { Search, ArrowRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import { kk } from "../i18n";
import { useId } from "react";
export function DestinationSearch({
  query,
  onChange,
  onSubmit,
}: {
  query: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const id = useId();
  return (
    <header className="travel-header">
      <Link to="/" className="travel-wordmark">
        {kk.brand.name}
      </Link>
      <form
        role="search"
        className="travel-search"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <Search size={21} />
        <label className="visually-hidden" htmlFor={id}>
          {kk.dashboard.searchLabel}
        </label>
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          placeholder={kk.travel.searchPlaceholder}
          maxLength={100}
        />
        {query && (
          <button
            className="icon-button"
            type="button"
            onClick={() => onChange("")}
            aria-label={kk.discovery.clear}
          >
            <X size={17} />
          </button>
        )}
        <button
          className="travel-search-submit"
          aria-label={kk.dashboard.search}
          type="submit"
        >
          <ArrowRight size={20} />
        </button>
      </form>
    </header>
  );
}
