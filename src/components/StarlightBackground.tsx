"use client";

const AMBIENT_SPECKS = [
  { top: "7%", left: "12%", size: 1.5, gold: true },
  { top: "14%", left: "79%", size: 1.5, gold: false },
  { top: "24%", left: "41%", size: 1.25, gold: false },
  { top: "36%", left: "89%", size: 1.5, gold: true },
  { top: "48%", left: "9%", size: 1.25, gold: false },
  { top: "62%", left: "66%", size: 1.5, gold: false },
  { top: "75%", left: "24%", size: 1.5, gold: true },
  { top: "86%", left: "83%", size: 1.25, gold: false },
  { top: "19%", left: "61%", size: 1.25, gold: true },
  { top: "57%", left: "34%", size: 1.25, gold: false },
];

export function StarlightBackground() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Zero-loop OLED ambient radial lighting (buttery smooth on Desktop & Safari) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 38% at 50% -6%, rgba(212, 175, 55, 0.085) 0%, rgba(161, 161, 170, 0.025) 48%, transparent 74%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle 420px at 88% 92%, rgba(212, 175, 55, 0.04) 0%, transparent 70%), radial-gradient(circle 380px at 10% 88%, rgba(161, 161, 170, 0.035) 0%, transparent 70%)",
        }}
      />

      <div className="absolute inset-0 opacity-40">
        {AMBIENT_SPECKS.map((star, idx) => (
          <span
            key={idx}
            className="absolute rounded-full"
            style={{
              top: star.top,
              left: star.left,
              width: `${star.size}px`,
              height: `${star.size}px`,
              backgroundColor: star.gold
                ? "rgba(212, 175, 55, 0.45)"
                : "rgba(228, 228, 231, 0.35)",
            }}
          />
        ))}
      </div>
    </div>
  );
}
