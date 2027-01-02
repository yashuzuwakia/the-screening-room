export const RUNTIMES = [
  { id: "short", maxMinutes: 90 },
  { id: "medium", maxMinutes: 120 },
  { id: "long", maxMinutes: 180 },
  { id: "any", maxMinutes: null },
];

// Look up the shortest and longest runtimes for the selected duration.
export const getRuntimeOption = (id) => RUNTIMES.find((r) => r.id === id);
