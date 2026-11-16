import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { Compass, X, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navigation } from "../../app/navigation";
import { format, kk } from "../i18n";
import { ApiStatus } from "./ApiStatus";

export function Sidebar({
  open,
  onClose,
  compact,
  onToggleCompact,
}: {
  open: boolean;
  onClose: () => void;
  compact: boolean;
  onToggleCompact: () => void;
}) {
  const sidebar = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.getElementById("mobile-menu-toggle");
    const first = sidebar.current?.querySelector<HTMLElement>("a, button");
    first?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
      if (event.key !== "Tab") return;
      const nodes = [
        ...(sidebar.current?.querySelectorAll<HTMLElement>(
          "a,button:not(:disabled),summary",
        ) ?? []),
      ].filter(
        (el) =>
          el.getClientRects().length > 0 &&
          getComputedStyle(el).visibility !== "hidden" &&
          (!el.closest("details:not([open])") || el.tagName === "SUMMARY"),
      );
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", keydown);
      before?.focus();
    };
  }, [open, onClose]);
  return (
    <aside
      id="main-sidebar"
      ref={sidebar}
      className={`sidebar ${open ? "is-open" : ""}`}
      aria-label={kk.shell.navigation}
    >
      <div className="sidebar-brand-row">
        <NavLink to="/" className="brand" onClick={onClose}>
          <span className="brand-mark">
            <Compass size={24} strokeWidth={1.8} />
          </span>
          <span className="brand-name">{kk.brand.name}</span>
        </NavLink>
        <button
          className="icon-button sidebar-close"
          aria-label={kk.shell.closeMenu}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <button
        className="sidebar-collapse"
        onClick={onToggleCompact}
        aria-label={compact ? kk.shell.expand : kk.shell.collapse}
        aria-expanded={!compact}
        aria-controls="sidebar-links"
        title={compact ? kk.shell.expand : kk.shell.collapse}
      >
        {compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
        <span>{kk.shell.collapse}</span>
      </button>
      <nav id="sidebar-links" aria-label={kk.shell.navigation}>
        {(["discover", "tools"] as const).map((group) => (
          <div className="nav-group" key={group}>
            <span className="visually-hidden">{kk.shell[group]}</span>
            {navigation
              .filter((item) => item.group === group)
              .map(({ path, label, icon: Icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={path === "/"}
                  title={compact ? label : undefined}
                  aria-label={label}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "active" : ""}`
                  }
                >
                  <Icon size={18} strokeWidth={1.65} />
                  <span className="nav-label">{label}</span>
                  <span className="nav-tooltip" aria-hidden="true">
                    {label}
                  </span>
                </NavLink>
              ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <ApiStatus />
        <p className="sidebar-version">
          {format(kk.shell.version, { version: "0.1" })}
        </p>
      </div>
    </aside>
  );
}
