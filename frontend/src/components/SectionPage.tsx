import { ArrowLeft, Construction } from "lucide-react";
import { Link } from "react-router-dom";
interface Props {
  eyebrow: string;
  title: string;
  description: string;
  next: string[];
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
        <span className="badge">Этап 01 · Foundation</span>
        <h2>Здесь начинается новое открытие</h2>
        <p>
          Раздел подготовлен для разработки. Данные и функции появятся на
          следующем этапе.
        </p>
        <ul>
          {next.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <Link className="button secondary" to="/">
          <ArrowLeft size={16} />
          На главную
        </Link>
      </div>
    </section>
  );
}
