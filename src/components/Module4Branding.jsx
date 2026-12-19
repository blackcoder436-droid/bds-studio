import React, { useEffect, useRef, useState } from 'react';
import {
  Stamp,
  Upload,
  Download,
  Image as ImageIcon,
  Eye,
  Copy,
  Check,
  CheckCircle2,
} from 'lucide-react';

export default function Module4Branding({
  mediaInfo,
  renderedResult,
  titleMy,
  setTitleMy,
  titleEn,
  setTitleEn,
  sayadaw,
  setSayadaw,
  rounds,
}) {
  // Watermark state
  const [logoInfo, setLogoInfo] = useState(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [wmPosition, setWmPosition] = useState('top-right');
  const [wmOpacity, setWmOpacity] = useState(0.7);
  const [wmScale, setWmScale] = useState(130);
  const [wmTarget, setWmTarget] = useState('multi');
  const [wmJob, setWmJob] = useState(null);
  const [applyingWm, setApplyingWm] = useState(false);

  // Thumbnail state
  const canvasRef = useRef(null);
  const [alignSide, setAlignSide] = useState('left');
  const [showSafeGuide, setShowSafeGuide] = useState(false);
  const [badgeText, setBadgeText] = useState(rounds > 1 ? `${rounds} ခေါက်` : 'တရားတော်');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    setBadgeText(rounds > 1 ? `${rounds} ခေါက်` : 'တရားတော်');
  }, [rounds]);

  const handleUploadLogo = async (file) => {
    setUploadingLogo(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/upload/media', { method: 'POST', body: form });
      const data = await resp.json();
      if (resp.ok) setLogoInfo(data);
    } finally {
      setUploadingLogo(false);
    }
  };

  const applyWatermark = async () => {
    const videoRelPath =
      wmTarget === 'multi' && renderedResult?.multiVideoRel
        ? renderedResult.multiVideoRel
        : renderedResult?.singleVideoRel;
    if (!videoRelPath || !logoInfo?.filename) return;

    setApplyingWm(true);
    setWmJob({ status: 'processing', stage: 'Applying logo watermark...', progress: 10 });

    try {
      const resp = await fetch('/api/apply-watermark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoRelPath,
          logoFile: logoInfo.filename,
          position: wmPosition,
          opacity: wmOpacity,
          scaleWidth: wmScale,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Watermark failed');

      const poll = setInterval(async () => {
        try {
          const jr = await fetch(`/api/jobs/${data.jobId}`);
          const jd = await jr.json();
          setWmJob(jd);
          if (jd.status === 'done' || jd.status === 'error') {
            clearInterval(poll);
            setApplyingWm(false);
          }
        } catch {
          clearInterval(poll);
          setApplyingWm(false);
        }
      }, 900);
    } catch (err) {
      setWmJob({ status: 'error', error: err.message, progress: 0 });
      setApplyingWm(false);
    }
  };

  // Thumbnail Canvas Render
  const bgSource = customBgUrl || (mediaInfo?.mediaType === 'image' ? mediaInfo.url : '');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = 1280;
    const H = 720;

    const drawAll = (img) => {
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#16110e');
      bgGrad.addColorStop(0.5, '#2b1c12');
      bgGrad.addColorStop(1, '#120d0a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      if (img) {
        const scale = Math.max(W / img.width, H / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }

      const scrim =
        alignSide === 'left'
          ? ctx.createLinearGradient(0, 0, W * 0.62, 0)
          : ctx.createLinearGradient(W, 0, W * 0.38, 0);
      scrim.addColorStop(0, 'rgba(8, 6, 5, 0.88)');
      scrim.addColorStop(0.6, 'rgba(8, 6, 5, 0.45)');
      scrim.addColorStop(1, 'rgba(8, 6, 5, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = 'rgba(245, 194, 107, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, W - 40, H - 40);

      const x = alignSide === 'left' ? 74 : W - 74;
      ctx.textAlign = alignSide === 'left' ? 'left' : 'right';

      if (badgeText.trim()) {
        ctx.font = '700 28px "Noto Sans Myanmar", "Padauk", sans-serif';
        const metrics = ctx.measureText(badgeText);
        const bw = metrics.width + 44;
        const bh = 52;
        const bx = alignSide === 'left' ? x : x - bw;
        const by = 88;
        ctx.fillStyle = 'rgba(245, 194, 107, 0.2)';
        ctx.strokeStyle = '#f5c26b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 26);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fde68a';
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, bx + bw / 2, by + 36);
        ctx.textAlign = alignSide === 'left' ? 'left' : 'right';
      }

      ctx.font = '700 90px "Noto Serif Myanmar", "Padauk", serif';
      const titleGrad = ctx.createLinearGradient(0, 195, 0, 335);
      titleGrad.addColorStop(0, '#fff7dc');
      titleGrad.addColorStop(0.55, '#f5c26b');
      titleGrad.addColorStop(1, '#d97706');
      ctx.shadowColor = 'rgba(0,0,0,0.88)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = titleGrad;
      ctx.fillText(titleMy || 'မေတ္တာသုတ်', x, 280, 680);

      ctx.shadowBlur = 10;
      ctx.font = '600 34px "Noto Sans Myanmar", "Padauk", sans-serif';
      ctx.fillStyle = '#f5f0ea';
      ctx.fillText(sayadaw || '', x, 370, 660);

      ctx.font = '500 27px system-ui, sans-serif';
      ctx.fillStyle = '#d6c7b2';
      ctx.fillText(titleEn || '', x, 430, 660);

      ctx.shadowBlur = 6;
      ctx.font = '600 24px "Noto Sans Myanmar", "Padauk", sans-serif';
      ctx.fillStyle = '#f5c26b';
      ctx.fillText('ကြာရိပ်ဓမ္မ တရားတော်များ', x, H - 70);
      ctx.shadowBlur = 0;

      if (showSafeGuide) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.fillRect(W - 190, H - 85, 165, 60);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.font = '600 18px sans-serif';
        ctx.fillText('YT Time Badge', W - 108, H - 48);
      }
    };

    if (bgSource) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawAll(img);
      img.onerror = () => drawAll(null);
      img.src = bgSource;
    } else {
      drawAll(null);
    }
  }, [bgSource, titleMy, titleEn, sayadaw, alignSide, badgeText, showSafeGuide]);

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.download = `thumbnail_${(titleEn || 'dhamma').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const ytTitle =
    rounds > 1
      ? `${titleMy} (${rounds} ခေါက်) — ${sayadaw} | ${titleEn} (${rounds}x) | ကြာရိပ်ဓမ္မ`
      : `${titleMy} — ${sayadaw} | ${titleEn} | ကြာရိပ်ဓမ္မ`;

  const ytDesc = `ကြာရိပ်ဓမ္မ တရားတော်များ (@KyarYeikDhamma) မှ တင်ဆက်ပေးလိုက်ပါသည်။

${titleMy}${rounds > 1 ? ` (${rounds} ခေါက်)` : ''} — ${sayadaw}
(${titleEn} with synchronized Pali/Myanmar subtitles & English CC)

---
Credit & Copyright Notice:
တရားတော် ရွတ်ဖတ်သံ၏ မူပိုင်ခွင့်မှာ ${sayadaw} နှင့် မူရင်းဖြန့်ဝေသူထံတွင်သာ ရှိပါသည်။

#ကြာရိပ်ဓမ္မ #${titleMy.replace(/\s+/g, '')} #တရားတော် #ပရိတ်တော် #MyanmarDhamma`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Section A: Logo / Watermark Applier */}
      <div className="card">
        <h2 className="card-title">
          <Stamp size={18} /> Module 4A: Logo / Watermark ကပ်ရန် (Optional — Video အကုန်မှန်ပြီးမှ ကပ်ပါ)
        </h2>

        <div className="row" style={{ gap: 14, alignItems: 'flex-end' }}>
          <div>
            <label className="label">Channel Logo PNG</label>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> {uploadingLogo ? 'တင်နေသည်...' : logoInfo ? 'Logo ပြောင်းရန်' : 'Logo PNG ထည့်ရန်'}
              <input
                type="file"
                accept="image/png,image/webp,image/*"
                hidden
                onChange={(e) => e.target.files?.[0] && handleUploadLogo(e.target.files[0])}
              />
            </label>
          </div>

          {logoInfo && (
            <span className="badge">
              <CheckCircle2 size={13} /> {logoInfo.originalName}
            </span>
          )}

          <div>
            <label className="label">ထားမည့်ထောင့်</label>
            <select className="select" value={wmPosition} onChange={(e) => setWmPosition(e.target.value)}>
              <option value="top-right">Top-Right (အကြံပြု)</option>
              <option value="top-left">Top-Left</option>
              <option value="bottom-right">Bottom-Right</option>
              <option value="bottom-left">Bottom-Left</option>
            </select>
          </div>

          <div>
            <label className="label">Opacity ({Math.round(wmOpacity * 100)}%)</label>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={wmOpacity}
              onChange={(e) => setWmOpacity(Number(e.target.value))}
              style={{ accentColor: '#f5c26b' }}
            />
          </div>

          <div>
            <label className="label">Size ({wmScale}px)</label>
            <input
              type="range"
              min={60}
              max={240}
              step={10}
              value={wmScale}
              onChange={(e) => setWmScale(Number(e.target.value))}
              style={{ accentColor: '#f5c26b' }}
            />
          </div>

          {renderedResult?.multiVideoRel && (
            <div>
              <label className="label">ကပ်မည့် Video</label>
              <select className="select" value={wmTarget} onChange={(e) => setWmTarget(e.target.value)}>
                <option value="multi">{rounds}-Rounds Video</option>
                <option value="single">1-Round Video</option>
              </select>
            </div>
          )}

          <button
            className="btn btn-primary"
            disabled={!logoInfo || !renderedResult?.singleVideoRel || applyingWm}
            onClick={applyWatermark}
          >
            <Stamp size={15} /> {applyingWm ? 'ကပ်နေသည်...' : 'Logo Watermark ကပ်မည်'}
          </button>
        </div>

        {wmJob && (
          <div style={{ marginTop: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: '0.82rem', color: '#f5c26b' }}>{wmJob.stage}</span>
              <span style={{ fontSize: '0.82rem' }}>{wmJob.progress}%</span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${wmJob.progress}%` }} />
            </div>
            {wmJob.status === 'error' && (
              <div style={{ color: '#fca5a5', fontSize: '0.82rem', marginTop: 6 }}>{wmJob.error}</div>
            )}
            {wmJob.status === 'done' && wmJob.outputs?.brandedVideoUrl && (
              <div className="row" style={{ marginTop: 10 }}>
                <a className="btn btn-primary btn-sm" href={wmJob.outputs.brandedVideoUrl} download>
                  <Download size={14} /> Branded Final MP4 ဒေါင်းလုဒ်ဆွဲရန်
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section B: HD Burmese Thumbnail + Upload Pack */}
      <div className="grid-2">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h3 className="card-title" style={{ margin: 0 }}>
              Module 4B: 1280×720 HD Thumbnail (မြန်မာစာ 100% မှန်)
            </h3>
            <button className="btn btn-sm" onClick={() => setShowSafeGuide((v) => !v)}>
              <Eye size={14} /> {showSafeGuide ? 'Guide ဖျောက်' : 'YT Safe Zone'}
            </button>
          </div>

          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            style={{ width: '100%', height: 'auto', borderRadius: 10, border: '1px solid #332a24' }}
          />

          <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
              <ImageIcon size={14} /> Thumbnail နောက်ခံပုံ ထည့်ရန်
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setCustomBgUrl(URL.createObjectURL(file));
                }}
              />
            </label>
            <button className="btn btn-primary btn-sm" onClick={downloadPng}>
              <Download size={14} /> Thumbnail PNG ဒေါင်းလုဒ်
            </button>
          </div>
        </div>

        <div className="card">
          <h3 className="card-title">Thumbnail စာသား &amp; YouTube Upload Pack</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="label">မြန်မာခေါင်းစဉ်</label>
                <input className="input font-serif-my" value={titleMy} onChange={(e) => setTitleMy(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Badge</label>
                <input className="input" value={badgeText} onChange={(e) => setBadgeText(e.target.value)} />
              </div>
            </div>

            <div className="row">
              <div style={{ flex: 1 }}>
                <label className="label">ဆရာတော်ဘွဲ့</label>
                <input className="input" value={sayadaw} onChange={(e) => setSayadaw(e.target.value)} />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">English Title</label>
                <input className="input" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
              </div>
            </div>

            <div className="row">
              <button
                className={`btn btn-sm ${alignSide === 'left' ? 'btn-primary' : ''}`}
                onClick={() => setAlignSide('left')}
              >
                စာသား ဘယ်ဘက်
              </button>
              <button
                className={`btn btn-sm ${alignSide === 'right' ? 'btn-primary' : ''}`}
                onClick={() => setAlignSide('right')}
              >
                စာသား ညာဘက်
              </button>
            </div>

            <div style={{ borderTop: '1px solid #2b231e', paddingTop: 10 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="label" style={{ margin: 0 }}>YouTube Title</span>
                <button className="btn btn-sm" onClick={() => copyText('t', ytTitle)}>
                  {copiedKey === 't' ? <Check size={13} /> : <Copy size={13} />} Copy
                </button>
              </div>
              <input className="input" readOnly value={ytTitle} />
            </div>

            <div>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <span className="label" style={{ margin: 0 }}>YouTube Description</span>
                <button className="btn btn-sm" onClick={() => copyText('d', ytDesc)}>
                  {copiedKey === 'd' ? <Check size={13} /> : <Copy size={13} />} Copy
                </button>
              </div>
              <textarea className="textarea" rows={4} readOnly value={ytDesc} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
