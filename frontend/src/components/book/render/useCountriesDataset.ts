import { useEffect, useState } from 'react';
import { loadCountriesData, loadedCountriesData, type CountriesDataset } from '@/components/atlas/countriesData';

/** Null until the outline dataset has loaded or if it cannot be loaded; callers draw without it. */
export function useCountriesDataset(): CountriesDataset | null {
  const [dataset, setDataset] = useState(loadedCountriesData);
  useEffect(() => {
    if (dataset) return;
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
  }, [dataset]);
  return dataset;
}
