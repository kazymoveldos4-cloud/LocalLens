import { SectionPage } from "../../components/SectionPage";
export function ExplorePage() {
  return (
    <SectionPage
      eyebrow="Explore"
      title="Исследуйте свой мир"
      description="Карта и реальные места рядом с вами."
      next={[
        "Интерактивная карта",
        "Поиск и фильтры мест",
        "Карточки с проверенными источниками",
      ]}
    />
  );
}
