import type {MouseEvent, ReactNode} from 'react';

/** Метка строки: невидимый элемент в ячейке, по которому `RowClickArea` узнаёт, какую строку нажали. */
export function RowMarker({id}: {id: string}) {
  return <span data-row-id={id} hidden />;
}

/** Нажатия по кнопкам, ссылкам, переключателям и меню в строке не открывают её. */
const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="button"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="combobox"], [role="dialog"]';

/**
 * Обёртка таблицы: нажатие по строке открывает её (`onRowClick` получает id из `RowMarker`).
 * Кнопки внутри строки работают как раньше. Без `onRowClick` строки не нажимаются.
 */
export function RowClickArea({onRowClick, children}: {onRowClick?: (id: string) => void; children: ReactNode}) {
  if (!onRowClick) return <>{children}</>;
  const handle = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(INTERACTIVE)) return;
    // Выделение текста мышью — не нажатие.
    if (window.getSelection()?.toString()) return;
    const row = target.closest('tr');
    const id = row?.querySelector('[data-row-id]')?.getAttribute('data-row-id');
    if (id) onRowClick(id);
  };
  return (
    <div className="row-click" onClick={handle}>
      {children}
    </div>
  );
}
