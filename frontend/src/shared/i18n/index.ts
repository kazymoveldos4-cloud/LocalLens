import messages from "../../locales/kk.json";
export const kk = messages;
export const LOCALE = kk.meta.locale;
export function format(
  template: string,
  values: Record<string, string | number> = {},
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    String(values[key] ?? match),
  );
}
export function number(value: number): string {
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 }).format(
    value,
  );
}
export function placeName(place: { id: string; name: string }): string {
  const translated = kk.places[place.id as keyof typeof kk.places];
  return typeof translated === "object" ? translated.name : place.name;
}
export class UiError extends Error {}
export function userError(error: unknown): string {
  if (error instanceof UiError) return error.message;
  if (
    error instanceof Error &&
    ["TimeoutError", "AbortError"].includes(error.name)
  )
    return kk.errors.timeout;
  return kk.errors.network;
}
export function invalidField(
  element: HTMLInputElement | HTMLTextAreaElement,
): void {
  element.setCustomValidity("");
  const validity = element.validity;
  element.setCustomValidity(
    validity.valueMissing
      ? kk.validation.required
      : validity.typeMismatch
        ? kk.validation.email
        : validity.tooShort
          ? format(kk.validation.minLength, { count: element.minLength })
          : kk.validation.invalid,
  );
}
