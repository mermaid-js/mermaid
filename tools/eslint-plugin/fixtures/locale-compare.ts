export const sorted = (names: string[]): string[] => [...names].sort((a, b) => a.localeCompare(b));
