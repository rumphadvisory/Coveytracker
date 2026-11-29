// Kennels: a dog's career across every property it has hunted (kennel members only). Pure helpers.
import type { DogCareerRow } from "../types/database";

export interface CareerLine {
  label: string;
  hunts: number;
  contacts: number;
  hours: number;
  perHour: number | null;
  miles: number;
  properties: number;
}

const line = (label: string, rows: DogCareerRow[]): CareerLine => {
  const hunts = rows.reduce((a, r) => a + Number(r.hunts), 0);
  const contacts = rows.reduce((a, r) => a + Number(r.contacts), 0);
  const hours = rows.reduce((a, r) => a + Number(r.hours), 0);
  return {
    label,
    hunts,
    contacts,
    hours,
    perHour: hours > 0 ? contacts / hours : null,
    miles: rows.reduce((a, r) => a + Number(r.miles), 0),
    properties: new Set(rows.map((r) => r.property_name)).size,
  };
};

/** Career total, then one line per season (newest first), and per property. */
export function careerSummary(rows: DogCareerRow[]): { total: CareerLine; seasons: CareerLine[]; properties: CareerLine[] } {
  const seasons = [...new Set(rows.map((r) => r.season))].sort().reverse();
  const props = [...new Set(rows.map((r) => r.property_name))].sort();
  return {
    total: line("Career", rows),
    seasons: seasons.map((s) => line(s, rows.filter((r) => r.season === s))),
    properties: props
      .map((p) => line(p, rows.filter((r) => r.property_name === p)))
      .sort((a, b) => b.contacts - a.contacts),
  };
}
