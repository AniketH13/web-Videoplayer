import { useEffect, useMemo, useRef, useState } from 'react';

interface AgeGateScreenProps {
  onVerified: () => void;
}

const RUNG_HEIGHT_PX = 44;
const LEGAL_AGE = 18;
const CURRENT_YEAR = new Date().getFullYear();

export function AgeGateScreen({ onVerified }: AgeGateScreenProps) {
  const currentYear = CURRENT_YEAR;

  //Descending ladder: currentYear down to currentYear - 95
  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = currentYear; y >= currentYear - 95; y -= 1) {
      list.push(y);
    }
    return list;
  }, [currentYear]);

  const defaultYear = Math.min(currentYear - 24, 2000);
  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [ageDeclined, setAgeDeclined] = useState(false);

  const ladderRef = useRef<HTMLDivElement | null>(null);
  const programmaticScrollRef = useRef(false);
  const scrollReleaseTimerRef = useRef<number | null>(null);

  const scrollToYear = (year: number, behavior: ScrollBehavior = 'smooth') => {
    const idx = years.indexOf(year);
    const container = ladderRef.current;
    if (idx === -1 || !container) return;

    programmaticScrollRef.current = true;
    if (scrollReleaseTimerRef.current !== null) {
      window.clearTimeout(scrollReleaseTimerRef.current);
    }

    container.scrollTo({
      top: idx * RUNG_HEIGHT_PX,
      behavior,
    });

    scrollReleaseTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, behavior === 'smooth' ? 320 : 60);
  };

  // Position ladder at default birth year on mount
  useEffect(() => {
    const idx = years.indexOf(defaultYear);
    if (idx !== -1 && ladderRef.current) {
      ladderRef.current.scrollTop = idx * RUNG_HEIGHT_PX;
    }
    return () => {
      if (scrollReleaseTimerRef.current !== null) {
        window.clearTimeout(scrollReleaseTimerRef.current);
      }
    };
  }, [defaultYear, years]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (programmaticScrollRef.current) return;
    const idx = Math.min(
      years.length - 1,
      Math.max(0, Math.round(e.currentTarget.scrollTop / RUNG_HEIGHT_PX))
    );
    const nextYear = years[idx];
    if (nextYear && nextYear !== selectedYear) {
      setSelectedYear(nextYear);
      if (ageDeclined) setAgeDeclined(false);
    }
  };

  const handlePickYear = (year: number) => {
    setSelectedYear(year);
    setAgeDeclined(false);
    scrollToYear(year, 'smooth');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIdx = years.indexOf(selectedYear);
    if (e.key === 'ArrowDown' && currentIdx < years.length - 1) {
      e.preventDefault();
      handlePickYear(years[currentIdx + 1]);
    } else if (e.key === 'ArrowUp' && currentIdx > 0) {
      e.preventDefault();
      handlePickYear(years[currentIdx - 1]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      handleConfirmAge();
    }
  };

  const handleConfirmAge = () => {
    const calculatedAge = currentYear - selectedYear;
    if (calculatedAge >= LEGAL_AGE) {
      onVerified();
    } else {
      setAgeDeclined(true);
    }
  };

  const decadeShortcuts = useMemo(() => {
    const candidates = [2010, 2005, 2000, 1995, 1990, 1980].filter(
      (y) => y <= currentYear && y >= currentYear - 95
    );
    return candidates;
  }, [currentYear]);

  const calculatedAge = currentYear - selectedYear;

  return (
    <div className="age-gate-screen">
      <div className="card age-gate-card">
        <div className="age-gate-brand">
          <span className="tuborg-badge tuborg-badge-lg">TUBORG</span>
          <span className="brand-sub">NEPAL</span>
        </div>

        <h1 className="age-gate-title">Select Your Birth Year</h1>
        <p className="hint-text">
          Scroll or tap the year ladder to verify you are {LEGAL_AGE}+ to enter.
        </p>

        <div className="year-ladder-shell">
          <div className="year-ladder-center-band" aria-hidden="true">
            <span className="ladder-rail-tick" />
            <span className="ladder-rail-tick" />
          </div>

          <div
            ref={ladderRef}
            className="year-ladder-viewport"
            role="listbox"
            tabIndex={0}
            aria-label="Select your birth year"
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
          >
            <div className="year-ladder-spacer" aria-hidden="true" />
            {years.map((year) => {
              const distance = Math.abs(years.indexOf(year) - years.indexOf(selectedYear));
              const isSelected = year === selectedYear;
              let rungClass = 'year-ladder-rung';
              if (isSelected) rungClass += ' rung-selected';
              else if (distance === 1) rungClass += ' rung-near';
              else rungClass += ' rung-far';

              return (
                <button
                  key={year}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={rungClass}
                  onClick={() => handlePickYear(year)}
                >
                  <span className="rung-year-num mono-time">{year}</span>
                </button>
              );
            })}
            <div className="year-ladder-spacer" aria-hidden="true" />
          </div>
        </div>

        <div className="decade-jumps" aria-label="Quick year jump">
          {decadeShortcuts.map((yr) => (
            <button
              key={yr}
              type="button"
              className={`decade-chip ${
                Math.abs(selectedYear - yr) <= 2 ? 'active' : ''
              }`}
              onClick={() => handlePickYear(yr)}
            >
              {yr}
            </button>
          ))}
        </div>

        {ageDeclined ? (
          <p className="form-error" role="alert">
            Sorry — born in <strong>{selectedYear}</strong> ({calculatedAge} yrs)
            is under the legal drinking age of {LEGAL_AGE}.
          </p>
        ) : (
          <p className="selected-birth-summary">
            Born in <strong className="mono-time">{selectedYear}</strong>
          </p>
        )}

        <button
          type="button"
          className="btn-primary age-enter-btn"
          onClick={handleConfirmAge}
        >
          Enter Experience
        </button>

        <p className="responsible-note">Enjoy Tuborg Responsibly &bull; 18+ Only</p>
      </div>
    </div>
  );
}
