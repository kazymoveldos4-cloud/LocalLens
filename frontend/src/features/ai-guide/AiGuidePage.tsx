import { SectionPage } from "../../components/SectionPage";
export function AiGuidePage() {
  return (
    <SectionPage
      eyebrow="AI Guide"
      title="Спросите AI-гида"
      description="Идеи для знакомства с новым местом."
      next={[
        "Python AI endpoint",
        "Лимиты запросов и валидация",
        "Источники рекомендаций",
      ]}
    />
  );
}
