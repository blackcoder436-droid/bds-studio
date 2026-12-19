import React, { useState } from 'react';
import { Film, Download, CheckCircle2, ArrowRight, AlertCircle } from 'lucide-react';

export default function Module3Composer({
  mediaInfo,
  audioInfo,
  subtitles,
  stylePreset,
  setStylePreset,
  rounds,
  setRounds,
  kenBurns,
  setKenBurns,
  titleEn,
  renderedResult,
  setRenderedResult,
  onApproveAndNext,
}) {
  const [resolution, setResolution] = useState('1080p');
  const [fontSize, setFontSize] = useState(54);
  const [job, setJob] = useState(null);
  const [rendering, setRendering] = useState(false);

  const ready = Boolean(mediaInfo?.filename && audioInfo?.filename);

  const startCompose = async () => {
    if (!ready) return;
    setRendering(true);
    setJob({ status: 'processing', stage: 'Starting FFmpeg video composer...', progress: 5 });

    try {
      const resp = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioFile: audioInfo.filename,
          mediaFile: mediaInfo.filename,
          mediaType: mediaInfo.mediaType,
          subtitles,
          stylePreset,
          fontName: 'Myanmar Text',
          fontSize,
          rounds,
          kenBurns,
          resolution,
          titleSlug: titleEn || 'dhamma',
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Render failed');

      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${data.jobId}`);
          const jd = await jr.json();
          setJob(jd);
          if (jd.status === 'done') {
            clearInterval(poll);
            setRendering(false);
            setRenderedResult(jd.outputs);
          } else if (jd.status === 'error') {
            clearInterval(poll);
            setRendering(false);
          }
        } catch {
          clearInterval(poll);
          setRendering(false);
        }
      }, 900);
    } catch (err) {
      setJob({ status: 'error', error: err.message, progress: 0 });
      setRendering(false);
    }
  };

  return (
    <div className="grid-2">
      {/* Left: Compose Controls */}
      <div className="card">
        <h2 className="card-title">
          <Film size={18} /> Module 3: Video ပေါင်းစပ်ခြင်း (Clean Video — Watermark မပါသေးပါ)
        </h2>

        {!ready && (
          <div
            style={{
              background: 'rgba(248, 113, 113, 0.1)',
              border: '1px solid rgba(248, 113, 113, 0.35)',
              color: '#fca5a5',
              borderRadius: 8,
              padding: 12,
              fontSize: '0.84rem',
              marginBottom: 14,
              display: 'flex',
              gap: 8,
            }}
          >
            <AlertCircle size={16} />
            <span>Step 1 (Animation) နဲ့ Step 2 (MP3 &amp; Transcript) ကို အရင်အတည်ပြုပေးပါ။</span>
          </div>
        )}

        <div
          style={{
            background: '#110e0d',
            border: '1px solid #2b231e',
            borderRadius: 10,
            padding: 12,
            marginBottom: 14,
            fontSize: '0.84rem',
          }}
        >
          <div style={{ marginBottom: 6 }}>
            <strong style={{ color: '#f5c26b' }}>Animation:</strong>{' '}
            {mediaInfo ? `${mediaInfo.originalName} (${mediaInfo.mediaType})` : 'မရွေးရသေးပါ'}
          </div>
          <div style={{ marginBottom: 6 }}>
            <strong style={{ color: '#f5c26b' }}>Audio:</strong>{' '}
            {audioInfo ? audioInfo.originalName : 'မရွေးရသေးပါ'}
          </div>
          <div>
            <strong style={{ color: '#f5c26b' }}>Subtitles:</strong> {subtitles.length} lines
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row">
            <div style={{ flex: 1 }}>
              <label className="label">Video အရှည် / အကြိမ်အရေအတွက်</label>
              <select
                className="select"
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
              >
                <option value={1}>၁ ခေါက်တည်း (Original)</option>
                <option value={3}>၃ ခေါက် (0%-CPU Instant Copy)</option>
                <option value={9}>၉ ခေါက် (~၁၉ မိနစ် — 0%-CPU Copy)</option>
                <option value={15}>၁၅ ခေါက် (~၃၀ မိနစ် — 0%-CPU Copy)</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">Resolution</label>
              <select
                className="select"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
              >
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p HD (ပိုမြန်)</option>
              </select>
            </div>
          </div>

          <div className="row">
            <div style={{ flex: 1 }}>
              <label className="label">Subtitle Animation Style</label>
              <select
                className="select"
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
              >
                <option value="golden-glow">Golden Glow + Smooth Fade</option>
                <option value="sacred-box">Dark Box + Smooth Fade</option>
                <option value="clean-classic">Clean Classic White + Fade</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">Subtitle Size ({fontSize}px)</label>
              <input
                type="range"
                min={38}
                max={72}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#f5c26b' }}
              />
            </div>
          </div>

          {mediaInfo?.mediaType === 'image' && (
            <label className="row" style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
              <input
                type="checkbox"
                checked={kenBurns}
                onChange={(e) => setKenBurns(e.target.checked)}
              />
              နောက်ခံပုံကို ဖြည်းဖြည်းချင်း Zoom လှုပ်ရှားမှု ထည့်မည်
            </label>
          )}

          <button
            className="btn btn-primary"
            style={{ padding: '12px 16px' }}
            disabled={!ready || rendering}
            onClick={startCompose}
          >
            <Film size={17} />
            {rendering ? 'Video ပေါင်းစပ်နေသည်...' : 'Clean Video Render ထုတ်မည်'}
          </button>

          {job && (
            <div
              style={{
                background: '#110e0d',
                border: '1px solid #332a24',
                borderRadius: 10,
                padding: 12,
              }}
            >
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: '0.84rem', color: '#f5c26b' }}>{job.stage}</span>
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>{job.progress}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${job.progress}%` }} />
              </div>
              {job.status === 'error' && (
                <div style={{ color: '#fca5a5', fontSize: '0.82rem', marginTop: 8 }}>
                  Error: {job.error}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right: Rendered Video Check + Gate to Module 4 */}
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 className="card-title" style={{ margin: 0 }}>
            ထွက်လာတဲ့ Video စစ်ဆေးရန်
          </h3>
          {renderedResult?.singleVideoUrl && (
            <span className="badge">
              <CheckCircle2 size={13} /> Rendered
            </span>
          )}
        </div>

        <div className="preview-stage">
          {renderedResult?.singleVideoUrl ? (
            <video
              key={renderedResult.singleVideoUrl}
              controls
              src={renderedResult.singleVideoUrl}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#78716c',
                fontSize: '0.85rem',
                padding: 20,
                textAlign: 'center',
              }}
            >
              Render ထုတ်ပြီးရင် ဒီနေရာမှာ Video ကို တိုက်ရိုက်ဖွင့်စစ်နိုင်ပါမည်
            </div>
          )}
        </div>

        {renderedResult?.singleVideoUrl && (
          <div className="row" style={{ marginTop: 12 }}>
            <a className="btn btn-sm" href={renderedResult.singleVideoUrl} download>
              <Download size={14} /> 1-Round MP4
            </a>
            {renderedResult.multiVideoUrl && (
              <a className="btn btn-sm" href={renderedResult.multiVideoUrl} download>
                <Download size={14} /> {rounds}-Rounds MP4
              </a>
            )}
            <a className="btn btn-sm" href={renderedResult.enSrtUrl} download>
              <Download size={14} /> English CC (.srt)
            </a>
          </div>
        )}

        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px solid #2b231e',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ fontSize: '0.82rem', color: '#a89f96' }}>
            Video အကုန်မှန်ကန်မှ Step 4 (Logo, Watermark &amp; Thumbnail) သွားပါ
          </span>
          <button
            className="btn btn-primary"
            disabled={!renderedResult?.singleVideoUrl}
            onClick={onApproveAndNext}
          >
            Video အတည်ပြုပြီး Step 4 သွားမည် <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
