import type { ServiceCategory, TimeSlot, BusinessHours } from "../protocols/handoff.js";

export interface BusinessConfig {
  id: string;
  name: string;
  categories: ServiceCategory[];
  slots: TimeSlot[];
  pricing: Partial<Record<ServiceCategory, [number, number]>>;
  service_area?: { center: { lat: number; lng: number }; radius_km: number };
  hours: BusinessHours;
  declineKeywords?: Array<{ keyword: string; suggestedCategory: ServiceCategory; detail: string }>;
}

function futureSlots(technicianName: string): TimeSlot[] {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  return [
    {
      start: new Date(tomorrow.getTime() + 9 * 3600000).toISOString(),
      end: new Date(tomorrow.getTime() + 11 * 3600000).toISOString(),
      technician: technicianName,
    },
    {
      start: new Date(tomorrow.getTime() + 13 * 3600000).toISOString(),
      end: new Date(tomorrow.getTime() + 15 * 3600000).toISOString(),
      technician: technicianName,
    },
    {
      start: new Date(tomorrow.getTime() + 2 * 86400000 + 10 * 3600000).toISOString(),
      end: new Date(tomorrow.getTime() + 2 * 86400000 + 12 * 3600000).toISOString(),
      technician: technicianName,
    },
  ];
}

export const BUSINESSES: BusinessConfig[] = [
  {
    id: "plumber-joe",
    name: "Joe's Plumbing",
    categories: ["plumbing"],
    slots: futureSlots("Joe Smith"),
    pricing: { plumbing: [150, 400] },
    hours: { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" },
  },
  {
    id: "electrician-bob",
    name: "Bob's Electrical",
    categories: ["electrical"],
    slots: futureSlots("Bob Jones"),
    pricing: { electrical: [100, 350] },
    hours: { days: [1, 2, 3, 4, 5], open: "07:00", close: "17:00" },
    declineKeywords: [
      { keyword: "ac", suggestedCategory: "hvac", detail: "Flickering lights with AC interaction is an HVAC issue, not electrical" },
    ],
  },
  {
    id: "hvac-alice",
    name: "Alice's HVAC",
    categories: ["hvac"],
    slots: futureSlots("Alice Chen"),
    pricing: { hvac: [200, 600] },
    hours: { days: [1, 2, 3, 4, 5, 6], open: "08:00", close: "20:00" },
  },
  {
    id: "handyman-dave",
    name: "Dave's Handyman Service",
    categories: ["general_maintenance"],
    slots: futureSlots("Dave Wilson"),
    pricing: { general_maintenance: [75, 200] },
    hours: { days: [0, 1, 2, 3, 4, 5, 6], open: "06:00", close: "22:00" },
  },
];
