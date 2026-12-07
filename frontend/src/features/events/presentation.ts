import { kk, format } from "../../shared/i18n";
import type { TravelEvent } from "../../lib/events";
import type { MapPoint } from "../../shared/features/data";
export function eventPoint(e: TravelEvent): MapPoint | null {
  return e.latitude === null || e.longitude === null
    ? null
    : {
        id: "event:" + e.id,
        label: e.name,
        country: e.country ?? undefined,
        description: e.description ?? undefined,
        lat: e.latitude,
        lng: e.longitude,
        source: e.ticket_url ?? undefined,
        zoom: 13,
      };
}
export function eventDate(e: TravelEvent) {
  if (!e.local_date) return kk.events6.unknownDate;
  const [year, month, day] = e.local_date.split("-").map(Number);
  const d = format(kk.events6.dateFormat, {
    year,
    day,
    month: kk.events6.months[month - 1],
  });
  let range = d;
  if (e.local_end_date && e.local_end_date !== e.local_date) {
    const [y, m, dayEnd] = e.local_end_date.split("-").map(Number);
    range += " – " + format(kk.events6.dateFormat, {
      year: y, day: dayEnd, month: kk.events6.months[m - 1],
    });
  }
  return (
    range +
    " · " +
    (e.local_time?.slice(0, 5) ?? kk.events6.unknownTime) +
    " · " +
    (e.timezone ?? kk.events6.unknownZone)
  );
}
export function eventPrice(e: TravelEvent) {
  if (!e.prices.length) return kk.events6.unknownPrice;
  return e.prices
    .map((p) => {
      if (!p.currency || p.minimum === null || p.maximum === null)
        return kk.events6.unknownPrice;
      const f = new Intl.NumberFormat(kk.meta.locale, {
        style: "currency",
        currency: p.currency,
      });
      return (
        f.format(Number(p.minimum)) +
        (p.minimum === p.maximum ? "" : " – " + f.format(Number(p.maximum)))
      );
    })
    .join(" · ");
}
export function tripWarnings(
  e: TravelEvent,
  trip: { start_date: string | null; end_date: string | null },
  day: number,
) {
  const warnings: string[] = [];
  if (e.phase === "ended") warnings.push(kk.events6.pastWarning);
  if (!e.local_date || !trip.start_date || !trip.end_date)
    warnings.push(kk.events6.noTripDates);
  else {
    if ((e.local_end_date ?? e.local_date) < trip.start_date || e.local_date > trip.end_date)
      warnings.push(kk.events6.outsideDates);
    const selected = new Date(trip.start_date + "T12:00:00Z");
    selected.setUTCDate(selected.getUTCDate() + day);
    const selectedDate = selected.toISOString().slice(0, 10);
    if (selectedDate < e.local_date || selectedDate > (e.local_end_date ?? e.local_date))
      warnings.push(kk.events6.wrongDay);
    if (e.local_end_date && e.local_end_date !== e.local_date)
      warnings.push(kk.events6.seriesWarning);
  }
  return warnings;
}

export function updatedDate(value: string) {
  const d = new Date(value);
  return (
    format(kk.events6.dateFormat, {
      year: d.getFullYear(),
      day: d.getDate(),
      month: kk.events6.months[d.getMonth()],
    }) +
    " · " +
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}

export function eventCountry(e: TravelEvent) {
  return (
    (e.country_code &&
      kk.events6.countries[
        e.country_code as keyof typeof kk.events6.countries
      ]) ||
    e.country ||
    ""
  );
}
