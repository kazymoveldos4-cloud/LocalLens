import { SectionPage } from "../../components/SectionPage";
export function CulturePage() {
  return (
    <SectionPage
      eyebrow="Culture"
      title="Почувствуйте характер места"
      description="Истории, традиции и культурные открытия."
      next={["Культурные места", "Истории и традиции", "Проверенные материалы"]}
    />
  );
}
