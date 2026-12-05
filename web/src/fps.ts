// Ограничение частоты кадров анимаций Mini App: не больше FPS кадров в секунду (меньше греет телефон).
// fpsGate() даёт проверку для одного цикла requestAnimationFrame: due(now) — пора ли рисовать этот кадр.
// Лишние кадры пропускаются равномерно: на экране 60 Гц рисуется 3 кадра из 4, на 120 Гц — 3 из 8.
export const FPS = 45;
export function fpsGate(fps = FPS) {
  const step = 1000 / fps;
  let last = -Infinity;
  return (now: number) => {
    if (now - last < step - 0.5) return false;
    last = Math.max(last + step, now - step);   // ровный шаг; после паузы — без догоняющей серии кадров
    return true;
  };
}
