interface AppleSpinnerProps {
  size?: number;
  className?: string;
}

const BLADES = Array.from({ length: 12 }, (_, i) => i);

/**
 * Authentic 12-blade macOS / iOS Activity Indicator
 */
export function AppleSpinner({ size = 18, className = "" }: AppleSpinnerProps) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {BLADES.map((i) => {
        const angle = i * 30;
        const delay = -(12 - i) * 0.08;
        return (
          <span
            key={i}
            className="apple-spinner-blade absolute left-1/2 top-[6%] w-[10%] h-[27%] rounded-full bg-current"
            style={{
              marginLeft: "-5%",
              transformOrigin: "50% 163%",
              transform: `rotate(${angle}deg)`,
              animationDelay: `${delay.toFixed(2)}s`,
            }}
          />
        );
      })}
    </span>
  );
}
