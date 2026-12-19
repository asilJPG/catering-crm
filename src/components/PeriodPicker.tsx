import {DateInput} from '@astryxdesign/core/DateInput';
import type {DateInputProps} from '@astryxdesign/core/DateInput';
import {Selector} from '@astryxdesign/core/Selector';
import {toISODate} from '../lib/format';

type ISODate = NonNullable<DateInputProps['value']>;

export type PeriodPreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'last_year'
  | 'all'
  | 'custom';

/** Период «с … по …» включительно, даты в формате YYYY-MM-DD. */
export type Period = {preset: PeriodPreset; from: string; to: string};

const PRESET_LABEL: Record<PeriodPreset, string> = {
  today: 'Сегодня',
  yesterday: 'Вчера',
  this_week: 'Текущая неделя',
  last_week: 'Прошлая неделя',
  this_month: 'Текущий месяц',
  last_month: 'Прошлый месяц',
  this_year: 'Текущий год',
  last_year: 'Прошлый год',
  all: 'За всё время',
  custom: 'Другой…',
};

/** Самая ранняя дата для «За всё время». */
const ALL_FROM = '2020-01-01';

/** Даты пресета от сегодняшнего дня. Неделя начинается с понедельника. */
export function presetRange(preset: Exclude<PeriodPreset, 'custom'>, now = new Date()): {from: string; to: string} {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const day = (offset: number) => toISODate(new Date(y, m, d + offset));
  const weekday = (now.getDay() + 6) % 7; // 0 = понедельник
  switch (preset) {
    case 'today':
      return {from: day(0), to: day(0)};
    case 'yesterday':
      return {from: day(-1), to: day(-1)};
    case 'this_week':
      return {from: day(-weekday), to: day(6 - weekday)};
    case 'last_week':
      return {from: day(-weekday - 7), to: day(-weekday - 1)};
    case 'this_month':
      return {from: toISODate(new Date(y, m, 1)), to: toISODate(new Date(y, m + 1, 0))};
    case 'last_month':
      return {from: toISODate(new Date(y, m - 1, 1)), to: toISODate(new Date(y, m, 0))};
    case 'this_year':
      return {from: `${y}-01-01`, to: `${y}-12-31`};
    case 'last_year':
      return {from: `${y - 1}-01-01`, to: `${y - 1}-12-31`};
    case 'all':
      return {from: ALL_FROM, to: `${y + 1}-12-31`};
  }
}

export function periodFor(preset: Exclude<PeriodPreset, 'custom'>): Period {
  return {preset, ...presetRange(preset)};
}

/** Попадает ли дата (или начало строки с датой) в период. */
export function inPeriod(period: Period, iso: string | undefined | null): boolean {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  return day >= period.from && day <= period.to;
}

/**
 * Выбор периода как в iiko: выпадающий список с готовыми периодами и рядом
 * всегда видны две даты «с» и «по». Правка дат переключает список на «Другой…».
 */
export function PeriodPicker({
  value,
  onChange,
  presets = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'last_year', 'custom'],
}: {
  value: Period;
  onChange: (period: Period) => void;
  presets?: PeriodPreset[];
}) {
  const choose = (preset: PeriodPreset) => {
    if (preset === 'custom') onChange({...value, preset});
    else onChange(periodFor(preset));
  };

  const setFrom = (from: string) => {
    const to = from > value.to ? from : value.to;
    onChange({preset: 'custom', from, to});
  };
  const setTo = (to: string) => {
    const from = to < value.from ? to : value.from;
    onChange({preset: 'custom', from, to});
  };

  return (
    // Сетка: на широком экране три поля в ряд, на узком — друг под другом, без наездов.
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: 12,
        alignItems: 'end',
        width: '100%',
        maxWidth: 680,
      }}>
      <Selector
        label="За период"
        width="100%"
        options={presets.map(preset => ({value: preset, label: PRESET_LABEL[preset]}))}
        value={value.preset}
        onChange={preset => choose(preset as PeriodPreset)}
      />
      <DateInput
        label="с"
        width="100%"
        weekStartsOn="mon"
        value={value.from as ISODate}
        onChange={date => {
          if (date) setFrom(date);
        }}
      />
      <DateInput
        label="по"
        width="100%"
        weekStartsOn="mon"
        value={value.to as ISODate}
        onChange={date => {
          if (date) setTo(date);
        }}
      />
    </div>
  );
}
