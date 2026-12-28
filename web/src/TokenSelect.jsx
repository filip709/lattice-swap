export default function TokenSelect({ label, value, options, onChange }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((t) => (
        <option key={t.address} value={t.address}>{t.symbol}{t.custom ? ' (added)' : ''}</option>
      ))}
    </select>
  );
}
