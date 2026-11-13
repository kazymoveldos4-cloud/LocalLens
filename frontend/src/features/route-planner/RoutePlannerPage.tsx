import { SectionPage } from "../../components/SectionPage";
export function RoutePlannerPage() {
  return (
    <SectionPage
      eyebrow="Route Planner"
      title="Соберите свой маршрут"
      description="Продумайте день вокруг интересных вам мест."
      next={[
        "Выбор реальных точек",
        "Расчёт на Python",
        "Сохранение личного маршрута",
      ]}
    />
  );
}
