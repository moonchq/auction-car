// Logo.tsx — логотип Cargoo: «carg» + два колеса вместо «oo» (как на экране загрузки в index.html).
const tread = Array.from({ length: 28 }, (_, i) => `<rect x="48.6" y="1.2" width="2.8" height="5" rx=".8" fill="#2b2b31" transform="rotate(${(i * 360) / 28} 50 50)"/>`).join('');
const spokes = Array.from({ length: 5 }, (_, i) => `<g transform="rotate(${i * 72} 50 50)"><path d="M47.2 42 L45.6 16.5 Q46.6 15.6 48 15.8 L49.4 42 Z" fill="url(#skX)"/><path d="M52.8 42 L54.4 16.5 Q53.4 15.6 52 15.8 L50.6 42 Z" fill="url(#skX)"/></g>`).join('');
const wheel = (id: string) => (`<defs><radialGradient id="rimX" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#f4f4f8"/><stop offset=".55" stop-color="#a9a9b2"/><stop offset="1" stop-color="#4b4b52"/></radialGradient>` +
  `<linearGradient id="skX" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fafafc"/><stop offset="1" stop-color="#9c9ca5"/></linearGradient></defs>` +
  `<circle cx="50" cy="50" r="49" fill="#141417"/>${tread}<circle cx="50" cy="50" r="41" fill="none" stroke="#202025" stroke-width="2"/>` +
  `<circle cx="50" cy="50" r="37.5" fill="url(#rimX)"/><circle cx="50" cy="50" r="34.5" fill="#17171b"/><circle cx="50" cy="50" r="27" fill="#34343a"/><circle cx="50" cy="50" r="20" fill="#26262b"/>` +
  `<path d="M27.5 36 A26 26 0 0 1 40 25 L43 31 A19 19 0 0 0 33.5 39.5 Z" fill="#ff6a2b"/>${spokes}<circle cx="50" cy="50" r="8.5" fill="#2c2c32"/><circle cx="50" cy="50" r="5" fill="#ff6a2b"/>`).replace(/X/g, id);

export function Logo({ size = 52 }: { size?: number }) {
  return (
    <div className="logo-mark" style={{ fontSize: size }}>
      <span>carg</span>
      <svg viewBox="0 0 100 100" dangerouslySetInnerHTML={{ __html: wheel('a') }} />
      <svg viewBox="0 0 100 100" dangerouslySetInnerHTML={{ __html: wheel('b') }} />
    </div>
  );
}
