import { SectionPage } from "../../components/SectionPage";
export function SavedPage() {
  return (
    <SectionPage
      eyebrow="Saved Places"
      title="Ваши будущие открытия"
      description="Сохраните места, к которым хочется вернуться."
      next={[
        "Авторизация Supabase",
        "Приватный список с RLS",
        "Проверка владельца записей",
      ]}
    />
  );
}
