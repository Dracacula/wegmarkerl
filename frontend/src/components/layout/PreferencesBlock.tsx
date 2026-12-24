import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@/components/ui';
import { useAuth } from '@/app/AuthContext';
import { useTheme, type Theme } from '@/theme/ThemeProvider';
import { getAppLocale } from '@/i18n';
import { usePublicConfigOptional, useTemperatureUnit } from '@/lib/weather';
import type { Locale, TemperatureUnit } from '@/lib/types';

export function PreferencesBlock() {
  const { t } = useTranslation();
  const { updateLocale } = useAuth();
  const { theme, setTheme } = useTheme();
  const publicConfig = usePublicConfigOptional();
  const [tempUnit, setTempUnit] = useTemperatureUnit(publicConfig?.defaultTemperatureUnit ?? 'c');
  const locale = getAppLocale();

  return (
    <div className="px-2 py-1.5 space-y-2.5">
      <div>
        <SegmentedControl<Theme>
          fullWidth
          value={theme}
          onValueChange={(next) => setTheme(next)}
          ariaLabel={`${t('app.themeLight')} / ${t('app.themeDark')} / ${t('app.themeSystem')}`}
          options={[
            { value: 'light', label: t('app.themeLight') },
            { value: 'dark', label: t('app.themeDark') },
            { value: 'system', label: t('app.themeSystem') },
          ]}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ink-secondary)] ps-0.5">
          {t('app.switchLanguage')}
        </span>
        <SegmentedControl<Locale>
          value={locale}
          onValueChange={(next) => {
            void updateLocale(next);
          }}
          ariaLabel={t('app.switchLanguage')}
          options={[
            { value: 'de', label: 'DE', ariaLabel: 'Deutsch' },
            { value: 'en', label: 'EN', ariaLabel: 'English' },
          ]}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ink-secondary)] ps-0.5">
          {t('weather.temperatureUnit')}
        </span>
        <SegmentedControl<TemperatureUnit>
          value={tempUnit}
          onValueChange={setTempUnit}
          ariaLabel={t('weather.temperatureUnit')}
          options={[
            { value: 'c', label: '°C', ariaLabel: t('weather.unitCelsius') },
            { value: 'f', label: '°F', ariaLabel: t('weather.unitFahrenheit') },
          ]}
        />
      </div>
    </div>
  );
}
