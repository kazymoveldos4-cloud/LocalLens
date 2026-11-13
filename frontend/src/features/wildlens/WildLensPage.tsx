import { SectionPage } from "../../components/SectionPage";
export function WildLensPage() {
  return (
    <SectionPage
      eyebrow="WildLens"
      title="Узнайте место с одного взгляда"
      description="Будущий анализ изображения с помощью Python и AI."
      next={[
        "Ограничение размера и проверка содержимого",
        "Приватное хранение",
        "Удаление метаданных геолокации",
      ]}
    />
  );
}
