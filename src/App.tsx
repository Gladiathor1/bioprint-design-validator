import { useCallback, useMemo, useState } from 'react';
import { loadSvg, SvgLoadError, type Design } from './core/svg/loader';
import { PROFILES, type PrinterProfile } from './core/profiles';
import { validate } from './core/validate';
import { toJsonReport, toMarkdownReport } from './core/report';
import { SAMPLES } from './samples';
import { Viewer } from './components/Viewer';
import { ScoreCard } from './components/ScoreCard';
import { FindingsList } from './components/FindingsList';
import { ProfilePanel } from './components/ProfilePanel';
import { RulesPanel } from './components/RulesPanel';
import { DesignPanel } from './components/DesignPanel';

export const REPO_URL = 'https://github.com/Gladiathor1/bioprint-design-validator';

interface Source {
  name: string;
  text: string;
  sampleId?: string;
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [source, setSource] = useState<Source>({ name: SAMPLES[3].file, text: SAMPLES[3].svg, sampleId: SAMPLES[3].id });
  const [profile, setProfile] = useState<PrinterProfile>(PROFILES[0]);
  const [disabled, setDisabled] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<string | null>(null);

  const loaded = useMemo((): { design: Design; error?: undefined } | { design?: undefined; error: string } => {
    try {
      return { design: loadSvg(source.text, source.name) };
    } catch (e) {
      return { error: e instanceof SvgLoadError ? e.message : `Could not read the file: ${(e as Error).message}` };
    }
  }, [source]);

  const result = useMemo(() => (loaded.design ? validate(loaded.design, profile, { disabled }) : null), [loaded, profile, disabled]);

  const openSource = useCallback((s: Source) => {
    setSource(s);
    setSelected(null);
  }, []);

  const baseName = source.name.replace(/\.svg$/i, '');

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
            <circle cx="16" cy="16" r="14" fill="var(--accent)" />
            <path d="M9 11h14M9 16h14M9 21h14" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <div>
            <h1>Bioprint Design Validator</h1>
            <p>Load an SVG design, check it against geometric and bioprinting rules, get a traceable printability score.</p>
          </div>
        </div>
        <a className="repo-link" href={REPO_URL} target="_blank" rel="noreferrer">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
          <span className="label">Source code</span>
        </a>
      </header>

      <main className="layout">
        <aside className="panel-col left">
          <DesignPanel
            current={source}
            onOpen={openSource}
            onDownloadCurrent={() => download(source.name, source.text, 'image/svg+xml')}
          />
          <ProfilePanel profile={profile} onChange={setProfile} />
          <RulesPanel
            disabled={disabled}
            onToggle={(id) =>
              setDisabled((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
          />
        </aside>

        <section className="viewer-col">
          {result ? (
            <Viewer result={result} selectedId={selected} onSelect={setSelected} onDropFile={openSource} />
          ) : (
            <div className="load-error card">
              <h2>Could not load “{source.name}”</h2>
              <p>{loaded.error}</p>
            </div>
          )}
        </section>

        <aside className="panel-col right">
          {result && (
            <>
              <ScoreCard result={result} />
              <FindingsList result={result} selectedId={selected} onSelect={setSelected} />
              <div className="card export">
                <h2>Report</h2>
                <p className="muted">Every deduction links back to a rule, a shape and a measurement.</p>
                <div className="btn-row">
                  <button className="btn" onClick={() => download(`${baseName}-report.md`, toMarkdownReport(result), 'text/markdown')}>
                    Download Markdown
                  </button>
                  <button className="btn" onClick={() => download(`${baseName}-report.json`, toJsonReport(result), 'application/json')}>
                    Download JSON
                  </button>
                </div>
              </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
}
