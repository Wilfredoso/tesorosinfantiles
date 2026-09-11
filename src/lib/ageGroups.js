export const AGE_GROUPS = [
  '0-12 meses',
  '1-2 años',
  '2-3 años',
  '3-4 años',
  '4-5 años',
  '5-6 años',
]

export function formatAgeGroups(ageGroups) {
  if (!ageGroups || !ageGroups.length) return 'Todas las edades'
  return ageGroups.join(' / ')
}
