import { SectionPage } from "../../components/SectionPage";
export function HiddenGemsPage() {
  return (
    <SectionPage
      eyebrow="Hidden Gems"
      title="В стороне от привычного"
      description="Маленькие места с большой историей."
      next={[
        "Подборка реальных мест",
        "Проверка публичности локаций",
        "Информация об источниках",
      ]}
    />
  );
}
