import { useRef } from 'react';
import { SAMPLES } from '../samples';

interface Props {
  current: { name: string; sampleId?: string };
  onOpen(source: { name: string; text: string; sampleId?: string }): void;
  onDownloadCurrent(): void;
}

export function readSvgFile(file: File, onOpen: Props['onOpen']) {
  file.text().then((text) => onOpen({ name: file.name, text }));
}

export function DesignPanel({ current, onOpen, onDownloadCurrent }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="card">
      <h2>Design</h2>
      <div className="samples">
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            className={`sample ${current.sampleId === s.id ? 'active' : ''}`}
            onClick={() => onOpen({ name: s.file, text: s.svg, sampleId: s.id })}
          >
            <span className="sample-title">{s.title}</span>
            <span className="sample-blurb">{s.blurb}</span>
          </button>
        ))}
      </div>
      <button className="dropzone" onClick={() => input.current?.click()}>
        <strong>Open your own SVG</strong>
        <span>or drop a file onto the canvas</span>
      </button>
      <input
        ref={input}
        type="file"
        accept=".svg,image/svg+xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) readSvgFile(f, onOpen);
          e.target.value = '';
        }}
      />
      <div className="current-file">
        <span className="muted">Loaded:</span> <code>{current.name}</code>
        <button className="link" onClick={onDownloadCurrent}>
          download
        </button>
      </div>
    </div>
  );
}
