import React, { useEffect, useRef, useState } from 'react';
import { Download, Smartphone, Sparkles, Image as ImageIcon, CheckCircle2 } from 'lucide-react';

export default function V3ThumbnailEditor({
  mediaInfo,
  library,
  burmeseTitle,
  setBurmeseTitle,
  englishSubtitle,
  setEnglishSubtitle,
  sayadawName,
  setSayadawName,
}) {
  const bigCanvasRef = useRef(null);
  const phoneCanvasRef = useRef(null);

  const [alignSide, setAlignSide] = useState('left');
  const [fontSize, setFontSize] = useState(136);
  const [autoFit, setAutoFit] = useState(true);
  const [textColor, setTextColor] = useState('gold'); // 'gold' | 'white'
  const [yOffset, setYOffset] = useState(0);
  const [gradStrength, setGradStrength] = useState(0.88);
  const [frameSec, setFrameSec] = useState(1);
  const [customBgUrl, setCustomBgUrl] = useState('');

  const [serverThumbUrl, setServerThumbUrl] = useState('');
  const [serverDownloadUrl, setServerDownloadUrl] = useState('');
  const [renderingServer, setRenderingServer] = useState(false);

  const bgSource =
    customBgUrl ||
    (mediaInfo?.mediaType === 'image' ? mediaInfo.url : '') ||
    library.images[0]?.url ||
    '';

  const computedSize = autoFit
    ? burmeseTitle.trim().length <= 10
      ? 144
      : burmeseTitle.trim().length <= 16
        ? 126
        : 112
    : Math.max(110, fontSize);

  useEffect(() => {
    const big = bigCanvasRef.current;
    const phone = phoneCanvasRef.current;
    if (!big) return;
    const ctx = big.getContext('2d');
    const W = 1280;
    const H = 720;

    const draw = (img) => {
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#18100b');
      bgGrad.addColorStop(1, '#0c0907');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      if (img) {
        const sc = Math.max(W / img.width, H / img.height);
        const dw = img.width * sc;
        const dh = img.height * sc;
        ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      }

      // Smooth feathered gradient (NO hard vertical edge!)
      const scrim =
        alignSide === 'left'
          ? ctx.createLinearGradient(0, 0, W * 0.66, 0)
          : ctx.createLinearGradient(W, 0, W * 0.34, 0);
      scrim.addColorStop(0, `rgba(6, 6, 8, ${gradStrength})`);
      scrim.addColorStop(0.55, `rgba(6, 6, 8, ${(gradStrength * 0.52).toFixed(2)})`);
      scrim.addColorStop(1, 'rgba(6, 6, 8, 0)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, 0, W, H);

      const x = alignSide === 'left' ? 68 : W - 68;
      ctx.textAlign = alignSide === 'left' ? 'left' : 'right';

      // HUGE Phone-Readable Burmese Title (110px–155px)
      const baseY = 305 + yOffset;
      ctx.font = `700 ${computedSize}px "Noto Serif Myanmar", "Padauk", serif`;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
      ctx.lineWidth = 14;
      ctx.shadowColor = 'rgba(0,0,0,0.92)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 6;

      if (textColor === 'gold') {
        const tg = ctx.createLinearGradient(0, baseY - computedSize, 0, baseY + 20);
        tg.addColorStop(0, '#fff9e6');
        tg.addColorStop(0.5, '#ffd166');
        tg.addColorStop(1, '#e09112');
        ctx.fillStyle = tg;
      } else {
        ctx.fillStyle = '#ffffff';
      }

      ctx.strokeText(burmeseTitle || 'မေတ္တာသုတ်', x, baseY, 760);
      ctx.fillText(burmeseTitle || 'မေတ္တာသုတ်', x, baseY, 760);

      // Crisp uppercase English subtitle underneath
      if (englishSubtitle.trim()) {
        ctx.lineWidth = 7;
        ctx.font = '700 42px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#f8fafc';
        const enText = englishSubtitle.trim().toUpperCase();
        ctx.strokeText(enText, x, baseY + 96, 720);
        ctx.fillText(enText, x, baseY + 96, 720);
      }

      // Optional Sayadaw line
      if (sayadawName.trim()) {
        ctx.lineWidth = 6;
        ctx.font = '600 36px "Noto Sans Myanmar", "Padauk", sans-serif';
        ctx.fillStyle = '#e2e8f0';
        const sy = englishSubtitle.trim() ? baseY + 165 : baseY + 98;
        ctx.strokeText(sayadawName.trim(), x, sy, 720);
        ctx.fillText(sayadawName.trim(), x, sy, 720);
      }

      ctx.shadowBlur = 0;

      // Mirror into Tiny Phone Feed Preview (168x94)
      if (phone) {
        const pctx = phone.getContext('2d');
        pctx.clearRect(0, 0, phone.width, phone.height);
        pctx.drawImage(big, 0, 0, phone.width, phone.height);
      }
    };

    if (bgSource) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => draw(img);
      img.onerror = () => draw(null);
      img.src = bgSource;
    } else {
      draw(null);
    }
  }, [bgSource, burmeseTitle, englishSubtitle, sayadawName, alignSide, computedSize, textColor, yOffset, gradStrength]);

  const renderServerHarfBuzzThumbnail = async () => {
    setRenderingServer(true);
    try {
      const resp = await fetch('/api/v3/thumbnail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaFile: mediaInfo?.filename || '',
          burmeseTitle,
          englishSubtitle,
          sayadawName,
          alignSide,
          fontSize: autoFit ? 0 : computedSize,
          textColor,
          frameSec,
        }),
      });
      const d = await resp.json();
      if (resp.ok) {
        setServerThumbUrl(`${d.imageUrl}?t=${Date.now()}`);
        setServerDownloadUrl(d.downloadUrl);
      }
    } finally {
      setRenderingServer(false);
    }
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 16, alignItems: 'start' }}>
        {/* Left: Dual Preview (Large + Tiny Phone Preview) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
              <strong style={{ fontSize: 14, color: 'var(--gold)' }}>
                1280×720 HD Thumbnail Preview (Font: {computedSize}px)
              </strong>
              <div className="row">
                <button
                  className="btn btn-primary btn-xs"
                  onClick={renderServerHarfBuzzThumbnail}
                  disabled={renderingServer}
                >
                  <Sparkles size={12} />
                  {renderingServer ? 'Rendering...' : 'Render from Animation Frame (HarfBuzz)'}
                </button>
                <button
                  className="btn btn-xs"
                  onClick={() => {
                    const a = document.createElement('a');
                    a.download = `thumbnail_1280x720.png`;
                    a.href = bigCanvasRef.current.toDataURL('image/png');
                    a.click();
                  }}
                >
                  <Download size={12} /> Canvas PNG
                </button>
              </div>
            </div>

            <canvas
              ref={bigCanvasRef}
              width={1280}
              height={720}
              style={{ width: '100%', height: 'auto', borderRadius: 8, border: '1px solid var(--border)' }}
            />

            {/* Tiny Phone Preview Check */}
            <div
              style={{
                marginTop: 12,
                padding: 12,
                background: 'var(--panel-2)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <canvas
                ref={phoneCanvasRef}
                width={168}
                height={94}
                style={{ width: 168, height: 94, borderRadius: 6, border: '1px solid var(--border)', flexShrink: 0 }}
              />
              <div>
                <div style={{ fontWeight: 600, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Smartphone size={14} color="#22d3ee" /> YouTube Mobile Feed Size Preview (168×94)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>
                  ဖုန်းမျက်နှာပြင်မှာ အသေးဆုံးအရွယ်နဲ့ ကြည့်ရင်တောင် မြန်မာစာ ရှင်းရှင်းလင်းလင်း
                  ဖတ်လို့ရ/မရ ဒီအသေးပုံမှာ တိုက်ရိုက်စစ်ဆေးပါ။
                </div>
              </div>
            </div>
          </div>

          {serverThumbUrl && (
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <span className="pill ok">
                  <CheckCircle2 size={11} /> Server HarfBuzz Rendered 1280×720 PNG (Animation Frame)
                </span>
                <a className="btn btn-primary btn-xs" href={serverDownloadUrl} download>
                  <Download size={12} /> Download Final PNG
                </a>
              </div>
              <img
                src={serverThumbUrl}
                alt="Server Thumbnail"
                style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)' }}
              />
            </div>
          )}
        </div>

        {/* Right: Thumbnail Typography & Layout Controls */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <strong style={{ fontSize: 14, color: 'var(--gold)' }}>Thumbnail Settings</strong>

          <div>
            <label className="label">Burmese Title (3–5 words max — Phone မှာ ဖတ်ရအောင် ကြီးကြီး)</label>
            <input
              className="input font-serif-my"
              value={burmeseTitle}
              onChange={(e) => setBurmeseTitle(e.target.value)}
              placeholder="မေတ္တာသုတ်"
            />
          </div>

          <div>
            <label className="label">English Subtitle (Small Uppercase)</label>
            <input
              className="input"
              value={englishSubtitle}
              onChange={(e) => setEnglishSubtitle(e.target.value)}
              placeholder="METTA SUTTA"
            />
          </div>

          <div>
            <label className="label">Sayadaw Name (Optional — စာရှုပ်ရင် အလွတ်ထားနိုင်သည်)</label>
            <input
              className="input"
              value={sayadawName}
              onChange={(e) => setSayadawName(e.target.value)}
              placeholder="မင်းကွန်းဆရာတော်ဘုရားကြီး"
            />
          </div>

          <div>
            <label className="label">Text Side (ဗုဒ္ဓဆင်းတုတော် မျက်နှာတော် မဖုံးတဲ့ဘက် ရွေးပါ)</label>
            <div className="row">
              <button
                className={`btn btn-xs ${alignSide === 'left' ? 'btn-primary' : ''}`}
                onClick={() => setAlignSide('left')}
              >
                Text Left (Buddha Right)
              </button>
              <button
                className={`btn btn-xs ${alignSide === 'right' ? 'btn-primary' : ''}`}
                onClick={() => setAlignSide('right')}
              >
                Text Right (Buddha Left)
              </button>
            </div>
          </div>

          <div className="row">
            <label className="row" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={autoFit} onChange={(e) => setAutoFit(e.target.checked)} />
              Auto-Fit Huge Size ({computedSize}px)
            </label>
          </div>

          {!autoFit && (
            <div>
              <label className="label">Manual Font Size ({fontSize}px — min 110px)</label>
              <input
                type="range"
                min={110}
                max={165}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#06b6d4' }}
              />
            </div>
          )}

          <div className="row">
            <div style={{ flex: 1 }}>
              <label className="label">Text Color</label>
              <select className="select" value={textColor} onChange={(e) => setTextColor(e.target.value)}>
                <option value="gold">Sacred Gold (ရွှေရောင်)</option>
                <option value="white">Pure White (အဖြူရောင်)</option>
              </select>
            </div>
            <div style={{ flex: 1 }}>
              <label className="label">Video Frame Sec</label>
              <input
                type="number"
                step="0.5"
                min={0}
                className="input"
                value={frameSec}
                onChange={(e) => setFrameSec(parseFloat(e.target.value) || 0)}
              />
            </div>
          </div>

          <div>
            <label className="label">Vertical Position ({yOffset}px)</label>
            <input
              type="range"
              min={-90}
              max={110}
              value={yOffset}
              onChange={(e) => setYOffset(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#06b6d4' }}
            />
          </div>

          <div>
            <label className="label">Smooth Gradient Darkness ({Math.round(gradStrength * 100)}%)</label>
            <input
              type="range"
              min={0.4}
              max={0.96}
              step={0.02}
              value={gradStrength}
              onChange={(e) => setGradStrength(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: '#06b6d4' }}
            />
          </div>

          <label className="btn btn-xs" style={{ cursor: 'pointer', width: '100%' }}>
            <ImageIcon size={13} /> Upload Custom Background Image (Optional)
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
        </div>
      </div>
    </div>
  );
}
