import { ArrowLeft, Construction } from "lucide-react";
import { Link } from "react-router-dom";
import { kk } from "../i18n";
interface Props {
  eyebrow: string;
  title: string;
  description: string;
  next: readonly string[];
}
export function SectionPage({ eyebrow, title, description, next }: Props) {
  return (
    <section className="section-page">
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p className="lead">{description}</p>
      <div className="empty-state">
        <span className="empty-icon">
          <Construction size={30} />
        </span>
        <span className="badge">{kk.placeholder.badge}</span>
        <h2>{kk.placeholder.title}</h2>
        <p>{kk.placeholder.description}</p>
        <ul>
          {next.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <Link className="button secondary" to="/">
          <ArrowLeft size={16} />
          {kk.common.backHome}
        </Link>
      </div>
    </section>
  );
}
