import React, { useEffect, useState } from 'react';

interface NumberFieldProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  className?: string;
  style?: React.CSSProperties;
  placeholder?: string;
}

/**
 * Ergonomic engineering numeric input:
 * - Accepts any precision (no HTML5 step mismatch popups)
 * - Supports both dot (.) and Russian comma (,) as decimal separator
 * - Allows clearing or typing "-" while editing without snapping to 0
 */
export const NumberField: React.FC<NumberFieldProps> = ({
  value,
  onChange,
  min,
  max,
  className = 'field-input',
  style,
  placeholder,
}) => {
  const [text, setText] = useState<string>(Number.isFinite(value) ? String(value) : '');
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(Number.isFinite(value) ? String(value) : '');
    }
  }, [value, focused]);

  const parseNum = (raw: string): number | null => {
    const normalized = raw.trim().replace(',', '.');
    if (normalized === '' || normalized === '-' || normalized === '.' || normalized === '-.') {
      return null;
    }
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  };

  const clamp = (n: number): number => {
    let res = n;
    if (min !== undefined && res < min) res = min;
    if (max !== undefined && res > max) res = max;
    return res;
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      style={style}
      placeholder={placeholder}
      value={text}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        // Allow digits, optional leading minus, and single dot/comma
        if (/^-?\d*[.,]?\d*$/.test(next)) {
          setText(next);
          const parsed = parseNum(next);
          if (parsed !== null) {
            onChange(clamp(parsed));
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = parseNum(text);
        if (parsed === null) {
          setText(Number.isFinite(value) ? String(value) : '0');
        } else {
          const clamped = clamp(parsed);
          onChange(clamped);
          setText(String(clamped));
        }
      }}
    />
  );
};
