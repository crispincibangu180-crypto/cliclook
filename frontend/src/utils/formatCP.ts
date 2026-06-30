export const formatCP = (cp: number): string => {
  if (cp === 0) return '0 CP';
  const thresholds = [
    { value: 1e9, suffix: 'B' },
    { value: 1e6, suffix: 'M' },
    { value: 1e3, suffix: 'k' }
  ];
  for (const threshold of thresholds) {
    if (Math.abs(cp) >= threshold.value) {
      const calculated = cp / threshold.value;
      const formatted = Number(calculated.toFixed(2)).toString();
      return `${formatted}${threshold.suffix} CP`;
    }
  }
  return `${cp} CP`;
};