/** By the hour on the mayor's own clock. */
export function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Good morning, Mayor.';
  if (hour >= 12 && hour < 18) return 'Good afternoon, Mayor.';
  if (hour >= 18 && hour < 22) return 'Good evening, Mayor.';
  return 'Up late, Mayor.';
}
