// Hisob qatorlari: kompyuterda yonma-yon, telefonda ustma-ust ("Haqiqiy tannarx", "Yo'qolgan tovarlar").
export interface CalcRow {
  name: string;
  value: string;
  note: string;
  tone?: 'warn' | 'danger';
}

export function Calc({ rows }: { rows: CalcRow[] }) {
  return (
    <dl className="calc">
      {rows.map((r) => (
        <div key={r.name} className={`calc__row${r.tone ? ` is-${r.tone}` : ''}`}>
          <dt>{r.name}</dt>
          <dd className="calc__value">{r.value}</dd>
          <dd className="calc__note">{r.note}</dd>
        </div>
      ))}
    </dl>
  );
}
