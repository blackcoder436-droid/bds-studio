import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, Copy, Check, Image as ImageIcon } from 'lucide-react';

export default function ProThumbnailAndExport({
  mediaInfo,
  library,
  titleMy,
  setTitleMy,
  titleEn,
  setTitleEn,
  sayadaw,
  setSayadaw,
  rounds,
}) {
  const canvasRef = useRef(null);
  const [alignSide, setAlignSide] = useState('left');
  const [showSafeGuide, setShowSafeGuide] = useState(false);
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const bgSource =
    customBgUrl ||
    (mediaInfo?.mediaType === 'image' ? mediaInfo.url : '') ||
    library.images[0]?.url ||
    '';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = 1280;
    const H = 720;

    const drawAll = (img) => {
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#140f0c');
      bgGrad.addColorStop(0.5, '#281b12');
      bgGrad.addColorStop(1, '#0e0a08');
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
      scrim.addColorStop(0, 'rgba(8, 6, 5, 0.86)');
      scrim.addColorStop(0.58, 'rgba(8, 6, 5, 0.42)');
      scrim.addColorStop(1, 'rgba(8, 6, 5, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);

      const x = alignSide === 'left' ? 76 : W - 76;
      ctx.textAlign = alignSide === 'left' ? 'left' : 'right';

      // Clean V2 Thumbnail Standard: 1 large Burmese title + optional Sayadaw + 1 small English line
      ctx.font = '700 96px "Noto Serif Myanmar", "Padauk", serif';
      const titleGrad = ctx.createLinearGradient(0, 190, 0, 340);
      titleGrad.addColorStop(0, '#fff7dc');
      titleGrad.addColorStop(0.55, '#f5c26b');
      titleGrad.addColorStop(1, '#d97706');
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = titleGrad;
      ctx.fillText(titleMy || 'မေတ္တာသုတ်', x, 295, 680);

      if (sayadaw?.trim()) {
        ctx.shadowBlur = 10;
        ctx.font = '600 34px "Noto Sans Myanmar", "Padauk", sans-serif';
        ctx.fillStyle = '#f5f0ea';
        ctx.fillText(sayadaw, x, 382, 660);
      }

      if (titleEn?.trim()) {
        ctx.shadowBlur = 8;
        ctx.font = '500 28px system-ui, sans-serif';
        ctx.fillStyle = '#d4dce4';
        ctx.fillText(titleEn, x, sayadaw?.trim() ? 442 : 385, 660);
      }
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
  }, [bgSource, titleMy, titleEn, sayadaw, alignSide, showSafeGuide]);

  const downloadPng = () => {
    const a = document.createElement('a');
    a.download = `thumbnail_${(titleEn || 'dhamma').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.png`;
    a.href = canvasRef.current.toDataURL('image/png');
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
    <div className="fluid-page">
      <div className="fluid-grid-2">
        <div className="panel-card">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>
              1280×720 HD Thumbnail Designer (HarfBuzz Myanmar)
            </h2>
            <button className="btn btn-xs" onClick={() => setShowSafeGuide((v) => !v)}>
              <Eye size={13} /> {showSafeGuide ? 'Hide Safe Zone' : 'YT Safe Zone'}
            </button>
          </div>

          <canvas
            ref={canvasRef}
            width={1280}
            height={720}
            style={{ width: '100%', height: 'auto', borderRadius: 8, border: '1px solid var(--border)' }}
          />

          <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
            <label className="btn btn-xs" style={{ cursor: 'pointer' }}>
              <ImageIcon size={13} /> Upload Scene Image
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setCustomBgUrl(URL.createObjectURL(f));
                }}
              />
            </label>
            <button className="btn btn-primary" onClick={downloadPng}>
              <Download size={14} /> Download 1280×720 PNG
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="panel-card">
            <h3 className="section-title">Thumbnail Typography</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="label">မြန်မာခေါင်းစဉ် (Large Primary)</label>
                <input className="input font-serif-my" value={titleMy} onChange={(e) => setTitleMy(e.target.value)} />
              </div>
              <div>
                <label className="label">ဆရာတော်ဘွဲ့ (Optional)</label>
                <input className="input" value={sayadaw} onChange={(e) => setSayadaw(e.target.value)} />
              </div>
              <div>
                <label className="label">English Subtitle (Single Line)</label>
                <input className="input" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
              </div>
              <div className="row">
                <button
                  className={`btn btn-xs ${alignSide === 'left' ? 'btn-primary' : ''}`}
                  onClick={() => setAlignSide('left')}
                >
                  Text Left (Avoid Right Buddha)
                </button>
                <button
                  className={`btn btn-xs ${alignSide === 'right' ? 'btn-primary' : ''}`}
                  onClick={() => setAlignSide('right')}
                >
                  Text Right (Avoid Left Buddha)
                </button>
              </div>
            </div>
          </div>

          <div className="panel-card">
            <h3 className="section-title">YouTube Upload Pack</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="label" style={{ margin: 0 }}>Video Title</span>
                  <button className="btn btn-xs" onClick={() => copyText('t', ytTitle)}>
                    {copiedKey === 't' ? <Check size={12} /> : <Copy size={12} />} Copy
                  </button>
                </div>
                <input className="input" readOnly value={ytTitle} />
              </div>
              <div>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="label" style={{ margin: 0 }}>Description</span>
                  <button className="btn btn-xs" onClick={() => copyText('d', ytDesc)}>
                    {copiedKey === 'd' ? <Check size={12} /> : <Copy size={12} />} Copy
                  </button>
                </div>
                <textarea className="textarea" rows={5} readOnly value={ytDesc} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
