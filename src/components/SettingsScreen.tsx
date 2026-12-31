import React from 'react';
import { lengthChoices } from '../engine/lengths';
import {
  DifficultyLevel,
  GenerationConfig,
  KeyCenter,
  LengthOption,
  StyleType
} from '../engine/types';
import { ALL_STYLES, STYLE_REGISTRY } from '../engine/styles';
import { ArrowRight, ChevronDown } from 'lucide-react';

interface SettingsScreenProps {
  config: GenerationConfig;
  onChangeConfig: (newConfig: GenerationConfig) => void;
  onStartReading: () => void;
  updateReady: boolean;
}

const COMMIT_URL = 'https://github.com/NeoSpark314/PianoSightReading/commit/';

const DIFFICULTY_OPTIONS: {
  level: DifficultyLevel;
  label: string;
  desc: string;
  details: string;
}[] = [
  {
    level: 1,
    label: 'Level I',
    desc: 'Early Int.',
    details: '0–1 ♯/♭ · Compact hand positions · Straightforward rhythms'
  },
  {
    level: 2,
    label: 'Level II',
    desc: 'Intermediate',
    details: '0–2 ♯/♭ · Ledger lines, pickups, triplets & occasional LH melodies'
  },
  {
    level: 3,
    label: 'Level III',
    desc: 'Late Int.',
    details: '0–4 ♯/♭ · Wide register shifts, LH melodies, modulations & richer voicings'
  }
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  config,
  onChangeConfig,
  onStartReading,
  updateReady
}) => {
  const activeDifficultyMeta =
    DIFFICULTY_OPTIONS.find(d => d.level === config.difficulty) || DIFFICULTY_OPTIONS[1];

  const handleStyleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onChangeConfig({ ...config, style: e.target.value as StyleType });
  };

  const handleKeyChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onChangeConfig({ ...config, keyCenter: e.target.value as KeyCenter });
  };

  const handleDifficultyChange = (difficulty: DifficultyLevel) => {
    onChangeConfig({ ...config, difficulty });
  };

  const handleLengthChange = (length: LengthOption) => {
    onChangeConfig({ ...config, length });
  };

  const selectedStyleMeta =
    config.style !== 'random' ? STYLE_REGISTRY[config.style] : undefined;

  const lengthOptions = (['short', 'standard', 'extended'] as const).map(value => {
    const sizes = lengthChoices(value, config.style);
    const label = value[0].toUpperCase() + value.slice(1);
    return { value, label, sub: Math.min(...sizes) + '–' + Math.max(...sizes) + ' Bars' };
  });

  return (
    <div className="settings-page">
      {updateReady && (
        <button type="button" onClick={() => window.location.reload()} className="update-notice">
          New version ready, tap to reload
        </button>
      )}

      {/* Masthead */}
      <header className="settings-masthead">
        <div className="settings-kicker">
          <span className="settings-kicker-rule" />
          <span>Piano Sight-Reading Studio</span>
          <span className="settings-kicker-rule" />
        </div>
        <h1 className="settings-title">Prima Vista</h1>
        <p className="settings-subtitle">
          Original repertoire studies generated for daily sight-reading practice.
        </p>
      </header>

      {/* Main Configuration Sheet */}
      <main className="settings-card">
        {/* Musical Style */}
        <div className="field-group">
          <label htmlFor="style-select" className="field-label">
            <span>Style</span>
            {selectedStyleMeta && (
              <span className="field-hint">
                {selectedStyleMeta.chooseTimeSignature
                  ? 'Varied Meters'
                  : selectedStyleMeta.timeSignature.name}
              </span>
            )}
          </label>
          <div className="select-wrapper">
            <select
              id="style-select"
              value={config.style}
              onChange={handleStyleChange}
              className="editorial-select"
            >
              <option value="random">All Styles (Random)</option>
              {ALL_STYLES.map(styleId => (
                <option key={styleId} value={styleId}>
                  {STYLE_REGISTRY[styleId].displayName}
                </option>
              ))}
            </select>
            <ChevronDown size={16} className="select-chevron" />
          </div>
          {selectedStyleMeta && (
            <div className="style-tags">
              {selectedStyleMeta.pedagogicalTags.map(tag => (
                <span key={tag} className="style-tag">
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Difficulty Level */}
        <div className="field-group">
          <span className="field-label">
            <span>Difficulty</span>
          </span>
          <div
            className="segmented-control segmented-control--3"
            role="group"
            aria-label="Difficulty level"
          >
            {DIFFICULTY_OPTIONS.map(opt => {
              const active = config.difficulty === opt.level;
              return (
                <button
                  key={opt.level}
                  type="button"
                  onClick={() => handleDifficultyChange(opt.level)}
                  className={`segment-btn ${active ? 'segment-btn--active' : ''}`}
                  aria-pressed={active}
                >
                  <span>{opt.label}</span>
                  <span className="segment-sub">{opt.desc}</span>
                </button>
              );
            })}
          </div>
          <p className="field-caption">{activeDifficultyMeta.details}</p>
        </div>

        {/* Key Signature */}
        <div className="field-group">
          <label htmlFor="key-select" className="field-label">
            <span>Key Signature</span>
          </label>
          <div className="select-wrapper">
            <select
              id="key-select"
              value={config.keyCenter}
              onChange={handleKeyChange}
              className="editorial-select"
            >
              <option value="random">Random (Matched to Difficulty)</option>
              <optgroup label="0–1 Sharps / Flats">
                <option value="C">C Major</option>
                <option value="Am">A Minor</option>
                <option value="G">G Major (1♯)</option>
                <option value="Em">E Minor (1♯)</option>
                <option value="F">F Major (1♭)</option>
                <option value="Dm">D Minor (1♭)</option>
              </optgroup>
              <optgroup label="2 Sharps / Flats">
                <option value="D">D Major (2♯)</option>
                <option value="Bm">B Minor (2♯)</option>
                <option value="Bb">B♭ Major (2♭)</option>
                <option value="Gm">G Minor (2♭)</option>
              </optgroup>
              <optgroup label="3 Sharps / Flats">
                <option value="A">A Major (3♯)</option>
                <option value="F#m">F♯ Minor (3♯)</option>
                <option value="Eb">E♭ Major (3♭)</option>
                <option value="Cm">C Minor (3♭)</option>
              </optgroup>
              <optgroup label="4 Sharps / Flats">
                <option value="E">E Major (4♯)</option>
                <option value="C#m">C♯ Minor (4♯)</option>
                <option value="Ab">A♭ Major (4♭)</option>
                <option value="Fm">F Minor (4♭)</option>
              </optgroup>
            </select>
            <ChevronDown size={16} className="select-chevron" />
          </div>
        </div>

        {/* Study Length */}
        <div className="field-group" style={{ marginBottom: 0 }}>
          <span className="field-label">
            <span>Study Length</span>
            <span className="field-hint">Page turns adapt to your screen and staff size</span>
          </span>
          <div
            className="segmented-control segmented-control--3"
            role="group"
            aria-label="Study length"
          >
            {lengthOptions.map(opt => {
              const active = config.length === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleLengthChange(opt.value)}
                  className={`segment-btn ${active ? 'segment-btn--active' : ''}`}
                  aria-pressed={active}
                >
                  <span>{opt.label}</span>
                  <span className="segment-sub">{opt.sub}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="settings-divider" />

        {/* Action Button */}
        <button type="button" onClick={onStartReading} className="primary-cta">
          <span>Open Sheet Music</span>
          <ArrowRight size={17} />
        </button>
      </main>

      {/* Footer Note */}
      <footer className="settings-footer">
        <p>
          Tap the left or right page margins to turn pages and navigate studies. Tap the center to
          toggle controls.
        </p>
        {__COMMIT__ && (
          <p className="settings-version">
            Updated{' '}
            {new Date(__COMMIT__.date).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
            {' · '}
            <a href={COMMIT_URL + __COMMIT__.id} target="_blank" rel="noreferrer">
              {__COMMIT__.id.slice(0, 7)}
            </a>
          </p>
        )}
      </footer>
    </div>
  );
};
