import { useEffect, useState } from 'react';
import { loadCountriesData, type CountriesDataset } from '@/components/atlas/countriesData';

/** Null until the outline dataset has loaded or if it cannot be loaded; callers draw without it. */
export function useCountriesDataset(): CountriesDataset | null {
  const [dataset, setDataset] = useState<CountriesDataset | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCountriesData()
      .then((loaded) => {
        if (!cancelled) setDataset(loaded);
      })
      .catch(() => {
        if (!cancelled) setDataset(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return dataset;
}
