import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Smartphone,
  Sparkles,
  Image as ImageIcon,
  Type,
  Sliders,
  Layers,
  Wand2,
  Copy,
  Check,
  RefreshCw,
  Upload,
  FlipHorizontal2,
  RotateCcw,
  Move,
  Grid,
  CheckCircle2,
} from 'lucide-react';

const PRESETS = [
  {
    id: 'sacred-gold',
    label: 'Sacred Gold',
    cfg: {
      textAlign: 'left',
      textX: 74,
      textY: 310,
      fontFamily: 'Noto Serif Myanmar',
      titleSize: 136,
      subSize: 40,
      sayadawSize: 34,
      titleMode: 'gold',
      titleColor: '#ffd166',
      subColor: '#f8fafc',
      sayadawColor: '#e2e8f0',
      strokeColor: '#09070a',
      strokeWidth: 10,
      shadowBlur: 24,
      scrimMode: 'left',
      scrimStrength: 0.84,
      scrimColor: '#08060a',
      vignette: 0.35,
      badgeEnabled: true,
      badgeText: 'မြန်မာစာတန်းထိုး',
      badgeBg: '#b45309',
      badgeColor: '#fffbeb',
      dividerEnabled: true,
      frameBorder: false,
    },
  },
  {
    id: 'dawn-minimal',
    label: 'Dawn Minimal',
    cfg: {
      textAlign: 'left',
      textX: 80,
      textY: 325,
      fontFamily: 'Padauk',
      titleSize: 128,
      subSize: 36,
      sayadawSize: 32,
      titleMode: 'solid',
      titleColor: '#ffffff',
      subColor: '#fde68a',
      sayadawColor: '#cbd5e1',
      strokeColor: '#000000',
      strokeWidth: 6,
      shadowBlur: 28,
      scrimMode: 'left',
      scrimStrength: 0.72,
      scrimColor: '#050814',
      vignette: 0.25,
      badgeEnabled: true,
      badgeText: 'ပါဠိတော်',
      badgeBg: '#0f172a',
      badgeColor: '#fde68a',
      dividerEnabled: true,
      frameBorder: true,
    },
  },
  {
    id: 'royal-crimson',
    label: 'Royal Crimson',
    cfg: {
      textAlign: 'left',
      textX: 74,
      textY: 315,
      fontFamily: 'Noto Serif Myanmar',
      titleSize: 142,
      subSize: 40,
      sayadawSize: 34,
      titleMode: 'gold',
      titleColor: '#ffe082',
      subColor: '#ffffff',
      sayadawColor: '#fde68a',
      strokeColor: '#1a0406',
      strokeWidth: 12,
      shadowBlur: 26,
      scrimMode: 'left',
      scrimStrength: 0.88,
      scrimColor: '#1a0608',
      vignette: 0.45,
      badgeEnabled: true,
      badgeText: 'တရားတော်များ',
      badgeBg: '#991b1b',
      badgeColor: '#fef3c7',
      dividerEnabled: true,
      frameBorder: true,
    },
  },
  {
    id: 'grand-center',
    label: 'Grand Center',
    cfg: {
      textAlign: 'center',
      textX: 640,
      textY: 505,
      fontFamily: 'Noto Serif Myanmar',
      titleSize: 130,
      subSize: 36,
      sayadawSize: 30,
      titleMode: 'gold',
      titleColor: '#ffd166',
      subColor: '#f8fafc',
      sayadawColor: '#e2e8f0',
      strokeColor: '#000000',
      strokeWidth: 11,
      shadowBlur: 24,
      scrimMode: 'bottom',
      scrimStrength: 0.88,
      scrimColor: '#06070a',
      vignette: 0.3,
      badgeEnabled: false,
      dividerEnabled: false,
      frameBorder: false,
    },
  },
];

const AI_MOODS = [
  { id: 'dawn-lotus', label: 'Dawn Golden Lotus Pond', desc: 'serene sunrise over a misty lotus pond with blooming pink and gold lotus flowers, warm golden sky reflections' },
  { id: 'starlit-pagoda', label: 'Starlit Myanmar Pagoda', desc: 'peaceful midnight indigo sky with distant glowing golden Myanmar stupas, gentle floating warm lanterns and mist' },
  { id: 'bodhi-aura', label: 'Sacred Bodhi Tree Glow', desc: 'sacred Bodhi tree leaves silhouetted against a warm golden dawn halo, peaceful temple courtyard mist, soft bokeh dust' },
  { id: 'forest-temple', label: 'Misty Forest Sanctuary', desc: 'tranquil misty mountain monastery in Myanmar at golden hour, soft sunbeams through trees, calm reflective water' },
];

export default function V3ThumbnailEditor({
  episodeId,
  mediaInfo,
  library,
  onRefreshLibrary,
  onSavedToEpisode,
  onOpenPublish,
  burmeseTitle,
  setBurmeseTitle,
  englishSubtitle,
  setEnglishSubtitle,
  sayadawName,
  setSayadawName,
}) {
  const bigCanvasRef = useRef(null);
  const phoneCanvasRef = useRef(null);
  const bgUploadRef = useRef(null);
  const logoUploadRef = useRef(null);

  const [tab, setTab] = useState('text'); // 'text' | 'bg' | 'logo' | 'ai'
  const [activePreset, setActivePreset] = useState('sacred-gold');

  // Background state
  const [bgMode, setBgMode] = useState(mediaInfo?.filename ? 'video-frame' : 'library'); // 'video-frame' | 'library' | 'custom'
  const [frameSec, setFrameSec] = useState(1.0);
  const [selectedLibraryImg, setSelectedLibraryImg] = useState('');
  const [customBgDataUrl, setCustomBgDataUrl] = useState('');
  const [bgZoom, setBgZoom] = useState(1.0);
  const [bgPanX, setBgPanX] = useState(0);
  const [bgPanY, setBgPanY] = useState(0);
  const [bgFlipX, setBgFlipX] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(105);
  const [saturation, setSaturation] = useState(108);
  const [scrimMode, setScrimMode] = useState('left'); // 'left' | 'right' | 'bottom' | 'radial' | 'none'
  const [scrimStrength, setScrimStrength] = useState(0.84);
  const [scrimColor, setScrimColor] = useState('#08060a');
  const [vignette, setVignette] = useState(0.35);

  // Typography & Layout state
  const [fontFamily, setFontFamily] = useState('Noto Serif Myanmar');
  const [textAlign, setTextAlign] = useState('left'); // 'left' | 'center' | 'right'
  const [textX, setTextX] = useState(74);
  const [textY, setTextY] = useState(310);
  const [titleSize, setTitleSize] = useState(136);
  const [subSize, setSubSize] = useState(40);
  const [sayadawSize, setSayadawSize] = useState(34);
  const [lineGap, setLineGap] = useState(1.0);
  const [bold, setBold] = useState(true);
  const [italic, setItalic] = useState(false);
  const [titleMode, setTitleMode] = useState('gold'); // 'gold' | 'solid'
  const [titleColor, setTitleColor] = useState('#ffd166');
  const [subColor, setSubColor] = useState('#f8fafc');
  const [sayadawColor, setSayadawColor] = useState('#e2e8f0');
  const [strokeColor, setStrokeColor] = useState('#09070a');
  const [strokeWidth, setStrokeWidth] = useState(10);
  const [shadowBlur, setShadowBlur] = useState(24);
  const [dividerEnabled, setDividerEnabled] = useState(true);
  const [frameBorder, setFrameBorder] = useState(false);

  // Pill Badge state
  const [badgeEnabled, setBadgeEnabled] = useState(true);
  const [badgeText, setBadgeText] = useState('မြန်မာစာတန်းထိုး');
  const [badgeBg, setBadgeBg] = useState('#b45309');
  const [badgeColor, setBadgeColor] = useState('#fffbeb');

  // Logo overlay state
  const autoLogoUrl = useMemo(() => {
    const imgs = library?.images || [];
    const wm = imgs.find((i) => /watermark|logo/i.test(i.filename || i.name || ''));
    return wm?.url || '';
  }, [library]);

  const [logoEnabled, setLogoEnabled] = useState(Boolean(autoLogoUrl));
  const [logoUrl, setLogoUrl] = useState(autoLogoUrl);
  const [logoSize, setLogoSize] = useState(96);
  const [logoOpacity, setLogoOpacity] = useState(0.85);
  const [logoX, setLogoX] = useState(1152);
  const [logoY, setLogoY] = useState(32);

  useEffect(() => {
    if (!logoUrl && autoLogoUrl) {
      setLogoUrl(autoLogoUrl);
      setLogoEnabled(true);
    }
  }, [autoLogoUrl, logoUrl]);

  // Interactive drag & guides
  const [dragTarget, setDragTarget] = useState('text'); // 'text' | 'logo'
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ mx: 0, my: 0, ox: 0, oy: 0 });
  const [showGuides, setShowGuides] = useState(false);

  // AI Prompt Helper state
  const [aiMood, setAiMood] = useState('dawn-lotus');
  const [aiStatueSide, setAiStatueSide] = useState('right'); // 'right' | 'left' | 'none'
  const [aiExtraNote, setAiExtraNote] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [syncingLib, setSyncingLib] = useState(false);

  // Server HarfBuzz fallback render + Save to Episode
  const [serverThumbUrl, setServerThumbUrl] = useState('');
  const [serverDownloadUrl, setServerDownloadUrl] = useState('');
  const [renderingServer, setRenderingServer] = useState(false);
  const [savingEpisode, setSavingEpisode] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const handleSaveToEpisode = async () => {
    if (!episodeId || !bigCanvasRef.current) return;
    const wasGuides = showGuides;
    if (wasGuides) setShowGuides(false);
    setSavingEpisode(true);
    setSavedNotice('');
    setTimeout(async () => {
      try {
        const dataUrl = bigCanvasRef.current.toDataURL('image/png');
        const resp = await fetch(`/api/episodes/${episodeId}/thumbnail`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl }),
        });
        const d = await resp.json();
        if (resp.ok) {
          setSavedNotice('Saved to Episode! Ready for YouTube Publish.');
          if (onSavedToEpisode) onSavedToEpisode(d.episode);
        }
      } finally {
        setSavingEpisode(false);
        if (wasGuides) setShowGuides(true);
      }
    }, wasGuides ? 60 : 0);
  };

  // Resolve active background image URL
  const bgSource = useMemo(() => {
    if (bgMode === 'custom' && customBgDataUrl) return customBgDataUrl;
    if (bgMode === 'library' && selectedLibraryImg) return selectedLibraryImg;
    if (mediaInfo?.filename) {
      return `/api/v3/extract-frame?file=${encodeURIComponent(mediaInfo.filename)}&sec=${frameSec}`;
    }
    return library?.images?.[0]?.url || '';
  }, [bgMode, customBgDataUrl, selectedLibraryImg, mediaInfo, frameSec, library]);

  // Cached loaded Image objects for smooth 60fps dragging
  const [loadedBgImg, setLoadedBgImg] = useState(null);
  const [loadedLogoImg, setLoadedLogoImg] = useState(null);

  useEffect(() => {
    if (!bgSource) {
      setLoadedBgImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (!cancelled) setLoadedBgImg(img); };
    img.onerror = () => { if (!cancelled) setLoadedBgImg(null); };
    img.src = bgSource;
    return () => { cancelled = true; };
  }, [bgSource]);

  useEffect(() => {
    if (!logoEnabled || !logoUrl) {
      setLoadedLogoImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (!cancelled) setLoadedLogoImg(img); };
    img.onerror = () => { if (!cancelled) setLoadedLogoImg(null); };
    img.src = logoUrl;
    return () => { cancelled = true; };
  }, [logoEnabled, logoUrl]);

  const applyPreset = (preset) => {
    setActivePreset(preset.id);
    const c = preset.cfg;
    setTextAlign(c.textAlign);
    setTextX(c.textX);
    setTextY(c.textY);
    setFontFamily(c.fontFamily);
    setTitleSize(c.titleSize);
    setSubSize(c.subSize);
    setSayadawSize(c.sayadawSize);
    setTitleMode(c.titleMode);
    setTitleColor(c.titleColor);
    setSubColor(c.subColor);
    setSayadawColor(c.sayadawColor);
    setStrokeColor(c.strokeColor);
    setStrokeWidth(c.strokeWidth);
    setShadowBlur(c.shadowBlur);
    setScrimMode(c.scrimMode);
    setScrimStrength(c.scrimStrength);
    setScrimColor(c.scrimColor);
    setVignette(c.vignette);
    setBadgeEnabled(c.badgeEnabled);
    if (c.badgeText) setBadgeText(c.badgeText);
    if (c.badgeBg) setBadgeBg(c.badgeBg);
    if (c.badgeColor) setBadgeColor(c.badgeColor);
    setDividerEnabled(c.dividerEnabled);
    setFrameBorder(c.frameBorder);
  };

  // Convert hex color to rgba
  const hexToRgba = (hex, a) => {
    const clean = String(hex || '#000000').replace('#', '').padEnd(6, '0');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return `rgba(${r},${g},${b},${a})`;
  };

  // Main 1280x720 WYSIWYG Canvas renderer
  useEffect(() => {
    const big = bigCanvasRef.current;
    const phone = phoneCanvasRef.current;
    if (!big) return;
    const ctx = big.getContext('2d');
    const W = 1280;
    const H = 720;

    ctx.clearRect(0, 0, W, H);

    // 1. Base dark fallback
    const baseGrad = ctx.createLinearGradient(0, 0, W, H);
    baseGrad.addColorStop(0, '#18100b');
    baseGrad.addColorStop(1, '#09070a');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Background Image with Zoom, Pan, Flip & Color Grading
    if (loadedBgImg) {
      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
      const baseScale = Math.max(W / loadedBgImg.width, H / loadedBgImg.height) * bgZoom;
      const dw = loadedBgImg.width * baseScale;
      const dh = loadedBgImg.height * baseScale;
      ctx.translate(W / 2 + bgPanX, H / 2 + bgPanY);
      if (bgFlipX) ctx.scale(-1, 1);
      ctx.drawImage(loadedBgImg, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }

    // 3. Smooth Gradient Scrim
    if (scrimMode !== 'none' && scrimStrength > 0) {
      let scrim = null;
      if (scrimMode === 'left') {
        scrim = ctx.createLinearGradient(0, 0, W * 0.72, 0);
        scrim.addColorStop(0, hexToRgba(scrimColor, scrimStrength));
        scrim.addColorStop(0.52, hexToRgba(scrimColor, scrimStrength * 0.5));
        scrim.addColorStop(1, hexToRgba(scrimColor, 0));
      } else if (scrimMode === 'right') {
        scrim = ctx.createLinearGradient(W, 0, W * 0.28, 0);
        scrim.addColorStop(0, hexToRgba(scrimColor, scrimStrength));
        scrim.addColorStop(0.52, hexToRgba(scrimColor, scrimStrength * 0.5));
        scrim.addColorStop(1, hexToRgba(scrimColor, 0));
      } else if (scrimMode === 'bottom') {
        scrim = ctx.createLinearGradient(0, H, 0, H * 0.25);
        scrim.addColorStop(0, hexToRgba(scrimColor, scrimStrength));
        scrim.addColorStop(0.55, hexToRgba(scrimColor, scrimStrength * 0.45));
        scrim.addColorStop(1, hexToRgba(scrimColor, 0));
      } else if (scrimMode === 'radial') {
        scrim = ctx.createRadialGradient(textX + 200, textY, 60, textX + 200, textY, 680);
        scrim.addColorStop(0, hexToRgba(scrimColor, scrimStrength));
        scrim.addColorStop(0.6, hexToRgba(scrimColor, scrimStrength * 0.35));
        scrim.addColorStop(1, hexToRgba(scrimColor, 0));
      }
      if (scrim) {
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 4. Cinematic Vignette
    if (vignette > 0) {
      const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.28, W / 2, H / 2, W * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, `rgba(0,0,0,${vignette})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // 5. Optional Subtle Gold Luxury Border
    if (frameBorder) {
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 200, 96, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(20, 20, W - 40, H - 40);
      ctx.restore();
    }

    // 6. Typography Stack (Pill Badge -> Title -> Divider -> English Subtitle -> Sayadaw)
    ctx.save();
    ctx.textAlign = textAlign;
    ctx.lineJoin = 'round';
    const fontStyle = `${italic ? 'italic ' : ''}${bold ? '800' : '600'}`;
    const fontStack = `"${fontFamily}", "Padauk", "Myanmar Text", serif`;

    // Pill Badge above Title
    if (badgeEnabled && badgeText.trim()) {
      ctx.save();
      ctx.font = `700 26px "Padauk", "Noto Sans Myanmar", sans-serif`;
      const bText = badgeText.trim();
      const tw = ctx.measureText(bText).width;
      const padX = 24;
      const bw = tw + padX * 2;
      const bh = 46;
      const bx = textAlign === 'left' ? textX : textAlign === 'right' ? textX - bw : textX - bw / 2;
      const by = textY - titleSize * 1.08 - 44;

      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = badgeBg;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 23);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 235, 180, 0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = badgeColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bText, bx + bw / 2, by + bh / 2 + 1);
      ctx.restore();
    }

    // Main Burmese Title
    ctx.textBaseline = 'alphabetic';
    ctx.font = `${fontStyle} ${titleSize}px ${fontStack}`;
    ctx.shadowColor = 'rgba(0,0,0,0.92)';
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetY = 6;

    const mainText = burmeseTitle.trim() || 'မေတ္တာသုတ်';
    if (strokeWidth > 0) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.strokeText(mainText, textX, textY, 900);
    }

    if (titleMode === 'gold') {
      const tg = ctx.createLinearGradient(0, textY - titleSize, 0, textY + 18);
      tg.addColorStop(0, '#fff9e6');
      tg.addColorStop(0.5, '#ffd166');
      tg.addColorStop(1, '#d98a0b');
      ctx.fillStyle = tg;
    } else {
      ctx.fillStyle = titleColor;
    }
    ctx.fillText(mainText, textX, textY, 900);

    // Optional Gold Divider Line
    let nextY = textY + Math.round(46 * lineGap);
    if (dividerEnabled) {
      ctx.save();
      ctx.shadowBlur = 8;
      const divW = 190;
      const dx = textAlign === 'left' ? textX : textAlign === 'right' ? textX - divW : textX - divW / 2;
      const dg = ctx.createLinearGradient(dx, 0, dx + divW, 0);
      if (textAlign === 'right') {
        dg.addColorStop(0, 'rgba(245, 200, 96, 0)');
        dg.addColorStop(1, 'rgba(245, 200, 96, 0.95)');
      } else if (textAlign === 'center') {
        dg.addColorStop(0, 'rgba(245, 200, 96, 0)');
        dg.addColorStop(0.5, 'rgba(245, 200, 96, 0.95)');
        dg.addColorStop(1, 'rgba(245, 200, 96, 0)');
      } else {
        dg.addColorStop(0, 'rgba(245, 200, 96, 0.95)');
        dg.addColorStop(1, 'rgba(245, 200, 96, 0)');
      }
      ctx.fillStyle = dg;
      ctx.fillRect(dx, nextY - 12, divW, 4);
      ctx.restore();
      nextY += Math.round(44 * lineGap);
    } else {
      nextY += Math.round(32 * lineGap);
    }

    // English Subtitle
    if (englishSubtitle.trim()) {
      ctx.font = `700 ${subSize}px system-ui, -apple-system, sans-serif`;
      const enText = englishSubtitle.trim().toUpperCase();
      if (strokeWidth > 0) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(4, Math.round(strokeWidth * 0.55));
        ctx.strokeText(enText, textX, nextY, 820);
      }
      ctx.fillStyle = subColor;
      ctx.fillText(enText, textX, nextY, 820);
      nextY += Math.round((subSize + 28) * lineGap);
    }

    // Sayadaw Name
    if (sayadawName.trim()) {
      ctx.font = `600 ${sayadawSize}px "Padauk", "Noto Sans Myanmar", sans-serif`;
      const sText = sayadawName.trim();
      if (strokeWidth > 0) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = Math.max(4, Math.round(strokeWidth * 0.5));
        ctx.strokeText(sText, textX, nextY, 820);
      }
      ctx.fillStyle = sayadawColor;
      ctx.fillText(sText, textX, nextY, 820);
    }
    ctx.restore();

    // 7. Channel Logo / Watermark Overlay
    if (logoEnabled && loadedLogoImg) {
      ctx.save();
      ctx.globalAlpha = logoOpacity;
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 14;
      const ratio = loadedLogoImg.height / (loadedLogoImg.width || 1);
      const lw = logoSize;
      const lh = logoSize * ratio;
      ctx.drawImage(loadedLogoImg, logoX, logoY, lw, lh);
      ctx.restore();
    }

    // 8. Optional Safe-Margin & Rule-of-Thirds Guides (hidden when downloading!)
    if (showGuides) {
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(56, 48, W - 112, H - 96);
      ctx.beginPath();
      ctx.moveTo(W / 3, 0); ctx.lineTo(W / 3, H);
      ctx.moveTo((W * 2) / 3, 0); ctx.lineTo((W * 2) / 3, H);
      ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.restore();
    }

    // Mirror into Tiny Phone Feed Preview (168x94)
    if (phone) {
      const pctx = phone.getContext('2d');
      pctx.clearRect(0, 0, phone.width, phone.height);
      pctx.drawImage(big, 0, 0, phone.width, phone.height);
    }
  }, [
    loadedBgImg, loadedLogoImg, bgZoom, bgPanX, bgPanY, bgFlipX,
    brightness, contrast, saturation, scrimMode, scrimStrength, scrimColor, vignette,
    fontFamily, textAlign, textX, textY, titleSize, subSize, sayadawSize, lineGap,
    bold, italic, titleMode, titleColor, subColor, sayadawColor, strokeColor, strokeWidth, shadowBlur,
    dividerEnabled, frameBorder, badgeEnabled, badgeText, badgeBg, badgeColor,
    burmeseTitle, englishSubtitle, sayadawName,
    logoEnabled, logoSize, logoOpacity, logoX, logoY, showGuides,
  ]);

  // Direct Canvas Drag Handlers (Mouse + Mobile Touch support for moving Text or Logo!)
  const getCanvasCoords = (e) => {
    const rect = bigCanvasRef.current.getBoundingClientRect();
    const pt = e.touches?.[0] || e.changedTouches?.[0] || e;
    return {
      x: ((pt.clientX - rect.left) / rect.width) * 1280,
      y: ((pt.clientY - rect.top) / rect.height) * 720,
    };
  };

  const handleMouseDown = (e) => {
    const pt = getCanvasCoords(e);
    setIsDragging(true);
    if (dragTarget === 'logo') {
      dragStartRef.current = { mx: pt.x, my: pt.y, ox: logoX, oy: logoY };
    } else {
      dragStartRef.current = { mx: pt.x, my: pt.y, ox: textX, oy: textY };
    }
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const pt = getCanvasCoords(e);
    const dx = pt.x - dragStartRef.current.mx;
    const dy = pt.y - dragStartRef.current.my;
    if (dragTarget === 'logo') {
      setLogoX(Math.max(0, Math.min(1220, Math.round(dragStartRef.current.ox + dx))));
      setLogoY(Math.max(0, Math.min(660, Math.round(dragStartRef.current.oy + dy))));
    } else {
      setTextX(Math.max(20, Math.min(1260, Math.round(dragStartRef.current.ox + dx))));
      setTextY(Math.max(80, Math.min(680, Math.round(dragStartRef.current.oy + dy))));
    }
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleDownloadCanvasPng = () => {
    const wasGuides = showGuides;
    if (wasGuides) setShowGuides(false);
    setTimeout(() => {
      const a = document.createElement('a');
      const slug = (englishSubtitle || 'dhamma').toLowerCase().replace(/[^a-z0-9]+/g, '_');
      a.download = `${slug}_thumbnail_1280x720.png`;
      a.href = bigCanvasRef.current.toDataURL('image/png');
      a.click();
      if (wasGuides) setShowGuides(true);
    }, wasGuides ? 60 : 0);
  };

  const handleUploadImageFile = (file, target) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (target === 'bg') {
        setCustomBgDataUrl(String(reader.result));
        setBgMode('custom');
      } else {
        setLogoUrl(String(reader.result));
        setLogoEnabled(true);
      }
    };
    reader.readAsDataURL(file);
  };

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
          alignSide: textAlign === 'right' ? 'right' : 'left',
          fontSize: titleSize,
          textColor: titleMode === 'gold' ? 'gold' : 'white',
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

  // Build Muse AI Clean Background Prompt
  const aiPromptText = useMemo(() => {
    const moodObj = AI_MOODS.find((m) => m.id === aiMood) || AI_MOODS[0];
    const statueRule =
      aiStatueSide === 'right'
        ? 'Place a serene, dignified, symmetrical golden meditating Buddha statue on a lotus throne on the RIGHT third of the frame, leaving clean dark misty negative space on the LEFT half for title typography.'
        : aiStatueSide === 'left'
          ? 'Place a serene, dignified, symmetrical golden meditating Buddha statue on a lotus throne on the LEFT third of the frame, leaving clean dark misty negative space on the RIGHT half for title typography.'
          : 'Scenic sacred temple atmosphere only — NO Buddha statue, NO human figures, clean atmospheric focal composition.';
    const extra = aiExtraNote.trim() ? ` Extra details: ${aiExtraNote.trim()}.` : '';
    return `Generate a 16:9 ultra-HD 1280x720 cinematic YouTube thumbnail background for "${burmeseTitle || 'မေတ္တာသုတ်'}" (${englishSubtitle || 'DHAMMA'}). Mood: ${moodObj.desc}. ${statueRule}${extra} STRICTLY NO text, NO Burmese letters, NO English words, NO logos, NO watermarks. After generating, upload it to Dhamma Studio using upload_image so I can style the Burmese text in the Thumbnail Studio.`;
  }, [aiMood, aiStatueSide, aiExtraNote, burmeseTitle, englishSubtitle]);

  const copyAiPrompt = () => {
    navigator.clipboard?.writeText(aiPromptText);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const syncAiLibrary = async () => {
    if (!onRefreshLibrary) return;
    setSyncingLib(true);
    try {
      await onRefreshLibrary();
    } finally {
      setSyncingLib(false);
    }
  };

  return (
    <div className="hub-page" style={{ padding: '14px 18px' }}>
      {/* Top Preset & Quick Action Bar */}
      <div
        className="card"
        style={{
          marginBottom: 14,
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--gold)' }}>Pro Presets:</span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              className={`btn btn-xs ${activePreset === p.id ? 'btn-primary' : ''}`}
              onClick={() => applyPreset(p)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button
            className={`btn btn-xs ${dragTarget === 'text' ? 'btn-primary' : ''}`}
            onClick={() => setDragTarget('text')}
            title="Canvas ပေါ်မှာ စာသားကို mouse နဲ့ ဆွဲရွှေ့ရန်"
          >
            <Move size={12} /> Drag: Text
          </button>
          <button
            className={`btn btn-xs ${dragTarget === 'logo' ? 'btn-primary' : ''}`}
            onClick={() => setDragTarget('logo')}
            title="Canvas ပေါ်မှာ Logo ကို mouse နဲ့ ဆွဲရွှေ့ရန်"
          >
            <Move size={12} /> Drag: Logo
          </button>
          <button
            className={`btn btn-xs ${showGuides ? 'btn-primary' : ''}`}
            onClick={() => setShowGuides((s) => !s)}
          >
            <Grid size={12} /> Guides
          </button>
          <button className="btn btn-gold btn-xs" onClick={handleDownloadCanvasPng}>
            <Download size={12} /> Download 1280×720 PNG
          </button>
        </div>
      </div>

      <div className="v3-split-grid">
        {/* Left: Interactive 1280x720 WYSIWYG Canvas + Phone Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--gold)' }}>
                1280×720 Interactive Thumbnail Canvas
                <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--muted)', marginLeft: 8 }}>
                  (Mouse နဲ့ {dragTarget === 'logo' ? 'Logo' : 'စာသား'} ကို တိုက်ရိုက်ဆွဲရွှေ့နိုင်သည်)
                </span>
              </div>
              <button
                className="btn btn-xs"
                onClick={renderServerHarfBuzzThumbnail}
                disabled={renderingServer}
                title="Optional Server FFmpeg Render"
              >
                <Sparkles size={12} />
                {renderingServer ? 'Rendering...' : 'Server HarfBuzz'}
              </button>
            </div>

            <canvas
              ref={bigCanvasRef}
              width={1280}
              height={720}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onTouchStart={(e) => { handleMouseDown(e); }}
              onTouchMove={(e) => { handleMouseMove(e); }}
              onTouchEnd={handleMouseUp}
              style={{
                width: '100%',
                height: 'auto',
                borderRadius: 8,
                border: '1px solid var(--border)',
                cursor: isDragging ? 'grabbing' : 'grab',
                touchAction: 'none',
                display: 'block',
              }}
            />

            {/* Quick Frame Scrubber if Episode has Animation */}
            {mediaInfo?.filename && bgMode === 'video-frame' && (
              <div
                className="row"
                style={{
                  marginTop: 10,
                  padding: '8px 12px',
                  background: 'var(--panel-2)',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  justifyContent: 'space-between',
                }}
              >
                <span style={{ fontSize: 11.5, color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                  Animation Frame: <strong style={{ color: '#22d3ee' }}>{frameSec.toFixed(1)}s</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={9.5}
                  step={0.5}
                  value={frameSec}
                  onChange={(e) => setFrameSec(Number(e.target.value))}
                  style={{ flex: 1, accentColor: '#22d3ee' }}
                />
              </div>
            )}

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
                  <Smartphone size={14} color="#22d3ee" /> YouTube Mobile Feed Preview (168×94)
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
                  <CheckCircle2 size={11} /> Server HarfBuzz Rendered 1280×720 PNG
                </span>
                <a className="btn btn-primary btn-xs" href={serverDownloadUrl} download>
                  <Download size={12} /> Download Server PNG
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

        {/* Right: 4-Tab Pro Design Inspector */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            <button className={`btn btn-xs ${tab === 'text' ? 'btn-primary' : ''}`} onClick={() => setTab('text')}>
              <Type size={12} /> Text
            </button>
            <button className={`btn btn-xs ${tab === 'bg' ? 'btn-primary' : ''}`} onClick={() => setTab('bg')}>
              <Sliders size={12} /> Bg/Color
            </button>
            <button className={`btn btn-xs ${tab === 'logo' ? 'btn-primary' : ''}`} onClick={() => setTab('logo')}>
              <Layers size={12} /> Logo
            </button>
            <button className={`btn btn-xs ${tab === 'ai' ? 'btn-primary' : ''}`} onClick={() => setTab('ai')}>
              <Wand2 size={12} /> AI Bg
            </button>
          </div>

          {/* TAB 1: TEXT & STYLE */}
          {tab === 'text' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="label">Burmese Title (အဓိကခေါင်းစဉ်ကြီး)</label>
                <input
                  className="input font-serif-my"
                  value={burmeseTitle}
                  onChange={(e) => setBurmeseTitle(e.target.value)}
                  placeholder="မေတ္တာသုတ်"
                />
              </div>

              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">English Subtitle</label>
                  <input
                    className="input"
                    value={englishSubtitle}
                    onChange={(e) => setEnglishSubtitle(e.target.value)}
                    placeholder="METTA SUTTA"
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Sayadaw / Extra Line</label>
                  <input
                    className="input"
                    value={sayadawName}
                    onChange={(e) => setSayadawName(e.target.value)}
                    placeholder="မင်းကွန်းဆရာတော်"
                  />
                </div>
              </div>

              {/* Pill Badge */}
              <div style={{ padding: 10, background: 'var(--panel-2)', borderRadius: 8, border: '1px solid var(--border)' }}>
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: badgeEnabled ? 8 : 0 }}>
                  <label className="row" style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                    <input type="checkbox" checked={badgeEnabled} onChange={(e) => setBadgeEnabled(e.target.checked)} />
                    Top Pill Badge (ဥပမာ - မြန်မာစာတန်းထိုး)
                  </label>
                  {badgeEnabled && (
                    <div className="row" style={{ gap: 6 }}>
                      <input type="color" value={badgeBg} onChange={(e) => setBadgeBg(e.target.value)} title="Badge Background" style={{ width: 26, height: 22, border: 'none', background: 'none' }} />
                      <input type="color" value={badgeColor} onChange={(e) => setBadgeColor(e.target.value)} title="Badge Text" style={{ width: 26, height: 22, border: 'none', background: 'none' }} />
                    </div>
                  )}
                </div>
                {badgeEnabled && (
                  <input className="input" value={badgeText} onChange={(e) => setBadgeText(e.target.value)} placeholder="မြန်မာစာတန်းထိုး" />
                )}
              </div>

              {/* Font & Align */}
              <div className="row">
                <div style={{ flex: 1.3 }}>
                  <label className="label">Font Family</label>
                  <select className="select" value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                    <option value="Noto Serif Myanmar">Noto Serif Myanmar (ကျက်သရေရှိ)</option>
                    <option value="Padauk">Padauk (ရှင်းလင်း)</option>
                    <option value="Noto Sans Myanmar">Noto Sans Myanmar (ခေတ်မီ)</option>
                    <option value="Myanmar Text">Myanmar Text</option>
                  </select>
                </div>
                <div style={{ flex: 1 }}>
                  <label className="label">Align & Style</label>
                  <div className="row" style={{ gap: 4 }}>
                    <button className={`btn btn-xs ${textAlign === 'left' ? 'btn-primary' : ''}`} onClick={() => { setTextAlign('left'); setTextX(74); }}>L</button>
                    <button className={`btn btn-xs ${textAlign === 'center' ? 'btn-primary' : ''}`} onClick={() => { setTextAlign('center'); setTextX(640); }}>C</button>
                    <button className={`btn btn-xs ${textAlign === 'right' ? 'btn-primary' : ''}`} onClick={() => { setTextAlign('right'); setTextX(1206); }}>R</button>
                    <button className={`btn btn-xs ${bold ? 'btn-primary' : ''}`} onClick={() => setBold(!bold)}><b>B</b></button>
                    <button className={`btn btn-xs ${italic ? 'btn-primary' : ''}`} onClick={() => setItalic(!italic)}><i>I</i></button>
                  </div>
                </div>
              </div>

              {/* Sizes */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="label">Title Size ({titleSize}px)</label>
                  <input type="range" min={70} max={180} value={titleSize} onChange={(e) => setTitleSize(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Subtitle Size ({subSize}px)</label>
                  <input type="range" min={22} max={68} value={subSize} onChange={(e) => setSubSize(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Sayadaw Size ({sayadawSize}px)</label>
                  <input type="range" min={20} max={54} value={sayadawSize} onChange={(e) => setSayadawSize(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Line Gap ({lineGap.toFixed(1)}x)</label>
                  <input type="range" min={0.7} max={1.6} step={0.1} value={lineGap} onChange={(e) => setLineGap(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>

              {/* Colors & Outline */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="label">Title Fill</label>
                  <div className="row" style={{ gap: 6 }}>
                    <select className="select" value={titleMode} onChange={(e) => setTitleMode(e.target.value)}>
                      <option value="gold">Gold Gradient</option>
                      <option value="solid">Custom Color</option>
                    </select>
                    {titleMode === 'solid' && (
                      <input type="color" value={titleColor} onChange={(e) => setTitleColor(e.target.value)} style={{ width: 34, height: 30, border: 'none', background: 'none' }} />
                    )}
                  </div>
                </div>
                <div>
                  <label className="label">Sub / Sayadaw / Stroke</label>
                  <div className="row" style={{ gap: 6 }}>
                    <input type="color" value={subColor} onChange={(e) => setSubColor(e.target.value)} title="Subtitle Color" style={{ width: 32, height: 30, border: 'none', background: 'none' }} />
                    <input type="color" value={sayadawColor} onChange={(e) => setSayadawColor(e.target.value)} title="Sayadaw Color" style={{ width: 32, height: 30, border: 'none', background: 'none' }} />
                    <input type="color" value={strokeColor} onChange={(e) => setStrokeColor(e.target.value)} title="Outline Stroke Color" style={{ width: 32, height: 30, border: 'none', background: 'none' }} />
                  </div>
                </div>
                <div>
                  <label className="label">Outline Width ({strokeWidth}px)</label>
                  <input type="range" min={0} max={20} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Shadow Glow ({shadowBlur}px)</label>
                  <input type="range" min={0} max={45} value={shadowBlur} onChange={(e) => setShadowBlur(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>

              {/* Accents */}
              <div className="row" style={{ gap: 14 }}>
                <label className="row" style={{ cursor: 'pointer', fontSize: 12 }}>
                  <input type="checkbox" checked={dividerEnabled} onChange={(e) => setDividerEnabled(e.target.checked)} />
                  Gold Divider Line
                </label>
                <label className="row" style={{ cursor: 'pointer', fontSize: 12 }}>
                  <input type="checkbox" checked={frameBorder} onChange={(e) => setFrameBorder(e.target.checked)} />
                  Luxury Gold Frame
                </label>
              </div>
            </div>
          )}

          {/* TAB 2: BACKGROUND & COLOR GRADING */}
          {tab === 'bg' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="label">Background Source</label>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {mediaInfo?.filename && (
                    <button
                      className={`btn btn-xs ${bgMode === 'video-frame' ? 'btn-primary' : ''}`}
                      onClick={() => setBgMode('video-frame')}
                    >
                      Animation Frame
                    </button>
                  )}
                  <button
                    className="btn btn-xs"
                    onClick={() => bgUploadRef.current?.click()}
                  >
                    <Upload size={12} /> Upload Custom Image
                  </button>
                  <input
                    ref={bgUploadRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => handleUploadImageFile(e.target.files?.[0], 'bg')}
                  />
                </div>
              </div>

              {(library?.images || []).length > 0 && (
                <div>
                  <label className="label">Or Pick from Studio / Muse AI Library</label>
                  <select
                    className="select"
                    value={bgMode === 'library' ? selectedLibraryImg : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedLibraryImg(e.target.value);
                        setBgMode('library');
                      }
                    }}
                  >
                    <option value="">— Library ပုံ ရွေးရန် ({library.images.length}) —</option>
                    {library.images.map((im) => (
                      <option key={im.filename} value={im.url}>
                        {im.name || im.filename}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Framing */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="label">Zoom ({Math.round(bgZoom * 100)}%)</label>
                  <input type="range" min={1} max={1.8} step={0.02} value={bgZoom} onChange={(e) => setBgZoom(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Flip & Reset</label>
                  <div className="row" style={{ gap: 6 }}>
                    <button className={`btn btn-xs ${bgFlipX ? 'btn-primary' : ''}`} onClick={() => setBgFlipX(!bgFlipX)}>
                      <FlipHorizontal2 size={12} /> Flip H
                    </button>
                    <button className="btn btn-xs" onClick={() => { setBgZoom(1); setBgPanX(0); setBgPanY(0); setBgFlipX(false); }}>
                      <RotateCcw size={12} /> Reset
                    </button>
                  </div>
                </div>
                <div>
                  <label className="label">Pan X ({bgPanX}px)</label>
                  <input type="range" min={-300} max={300} value={bgPanX} onChange={(e) => setBgPanX(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Pan Y ({bgPanY}px)</label>
                  <input type="range" min={-200} max={200} value={bgPanY} onChange={(e) => setBgPanY(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>

              {/* Color Grading */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div>
                  <label className="label">Bright ({brightness}%)</label>
                  <input type="range" min={50} max={140} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Contrast ({contrast}%)</label>
                  <input type="range" min={60} max={150} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Saturate ({saturation}%)</label>
                  <input type="range" min={50} max={160} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>

              {/* Gradient Scrim */}
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label className="label">Dark Gradient Scrim</label>
                  <select className="select" value={scrimMode} onChange={(e) => setScrimMode(e.target.value)}>
                    <option value="left">Left Side (Text Left)</option>
                    <option value="right">Right Side (Text Right)</option>
                    <option value="bottom">Bottom Fade</option>
                    <option value="radial">Soft Glow Behind Text</option>
                    <option value="none">None</option>
                  </select>
                </div>
                <div>
                  <label className="label">Scrim Tint</label>
                  <input type="color" value={scrimColor} onChange={(e) => setScrimColor(e.target.value)} style={{ width: 42, height: 32, border: 'none', background: 'none' }} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="label">Scrim Strength ({Math.round(scrimStrength * 100)}%)</label>
                  <input type="range" min={0} max={1} step={0.04} value={scrimStrength} onChange={(e) => setScrimStrength(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Vignette ({Math.round(vignette * 100)}%)</label>
                  <input type="range" min={0} max={0.85} step={0.05} value={vignette} onChange={(e) => setVignette(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LOGO & POSITION */}
          {tab === 'logo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="row" style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                <input type="checkbox" checked={logoEnabled} onChange={(e) => setLogoEnabled(e.target.checked)} />
                Show Channel Logo / Watermark on Thumbnail
              </label>

              <div className="row" style={{ gap: 6 }}>
                <select
                  className="select"
                  value={logoUrl}
                  onChange={(e) => { setLogoUrl(e.target.value); setLogoEnabled(true); }}
                >
                  <option value="">— Library မှ Logo ရွေးရန် —</option>
                  {(library?.images || []).map((im) => (
                    <option key={im.filename} value={im.url}>
                      {im.name || im.filename}
                    </option>
                  ))}
                </select>
                <button className="btn btn-xs" onClick={() => logoUploadRef.current?.click()}>
                  <Upload size={12} /> Upload
                </button>
                <input
                  ref={logoUploadRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => handleUploadImageFile(e.target.files?.[0], 'logo')}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label className="label">Logo Size ({logoSize}px)</label>
                  <input type="range" min={48} max={240} value={logoSize} onChange={(e) => setLogoSize(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
                <div>
                  <label className="label">Logo Opacity ({Math.round(logoOpacity * 100)}%)</label>
                  <input type="range" min={0.15} max={1} step={0.05} value={logoOpacity} onChange={(e) => setLogoOpacity(Number(e.target.value))} style={{ width: '100%', accentColor: '#06b6d4' }} />
                </div>
              </div>

              <div>
                <label className="label">Quick Corner Snap (သို့ Drag: Logo နှိပ်ပြီး Canvas ပေါ် ဆွဲရွှေ့ပါ)</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button className="btn btn-xs" onClick={() => { setLogoX(34); setLogoY(30); }}>Top-Left</button>
                  <button className="btn btn-xs" onClick={() => { setLogoX(1280 - logoSize - 34); setLogoY(30); }}>Top-Right</button>
                  <button className="btn btn-xs" onClick={() => { setLogoX(34); setLogoY(720 - logoSize - 30); }}>Bottom-Left</button>
                  <button className="btn btn-xs" onClick={() => { setLogoX(1280 - logoSize - 34); setLogoY(720 - logoSize - 30); }}>Bottom-Right</button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: AI BACKGROUND GENERATOR (MUSE AI MCP — ZERO API KEY) */}
          {tab === 'ai' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                API Key မလိုဘဲ **Muse AI** ကို Clean Thumbnail Background (စာသားမပါ) ထုတ်ခိုင်းပြီး MCP `upload_image` နဲ့ ဒီ Studio ထဲ တိုက်ရိုက်သွင်းနိုင်ပါတယ်။
              </div>

              <div>
                <label className="label">Scene Mood Preset</label>
                <select className="select" value={aiMood} onChange={(e) => setAiMood(e.target.value)}>
                  {AI_MOODS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label">Buddha Statue Placement</label>
                <div className="row" style={{ gap: 6 }}>
                  <button className={`btn btn-xs ${aiStatueSide === 'right' ? 'btn-primary' : ''}`} onClick={() => setAiStatueSide('right')}>Buddha Right</button>
                  <button className={`btn btn-xs ${aiStatueSide === 'left' ? 'btn-primary' : ''}`} onClick={() => setAiStatueSide('left')}>Buddha Left</button>
                  <button className={`btn btn-xs ${aiStatueSide === 'none' ? 'btn-primary' : ''}`} onClick={() => setAiStatueSide('none')}>Scenic Only</button>
                </div>
              </div>

              <div>
                <label className="label">Custom Extra Details (Optional)</label>
                <input
                  className="input"
                  value={aiExtraNote}
                  onChange={(e) => setAiExtraNote(e.target.value)}
                  placeholder="ဥပမာ - golden sunset rays, floating lanterns, waterfall..."
                />
              </div>

              <div>
                <label className="label">Ready Prompt for Muse AI (Copy ပြီး Muse Chat မှာ ပို့ပါ)</label>
                <textarea
                  className="textarea"
                  rows={5}
                  readOnly
                  value={aiPromptText}
                  style={{ fontSize: 11.5, lineHeight: 1.5 }}
                />
              </div>

              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-primary btn-xs" style={{ flex: 1 }} onClick={copyAiPrompt}>
                  {copiedPrompt ? <Check size={12} /> : <Copy size={12} />}
                  {copiedPrompt ? 'Copied! Send to Muse AI' : 'Copy Muse AI Prompt'}
                </button>
                <button className="btn btn-xs" onClick={syncAiLibrary} disabled={syncingLib}>
                  <RefreshCw size={12} /> {syncingLib ? 'Syncing...' : 'Sync AI Library'}
                </button>
              </div>
            </div>
          )}

          {/* Bottom Primary Save to Episode + Download Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            {episodeId && (
              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={savingEpisode}
                onClick={handleSaveToEpisode}
              >
                <CheckCircle2 size={14} /> {savingEpisode ? 'Saving Thumbnail...' : 'Save Thumbnail to Episode (For YouTube Auto-Upload)'}
              </button>
            )}
            {savedNotice && (
              <div className="row" style={{ justifyContent: 'space-between', fontSize: 11.5, color: '#4ade80' }}>
                <span>✅ {savedNotice}</span>
                {onOpenPublish && (
                  <button className="btn btn-gold btn-xs" onClick={onOpenPublish}>
                    Next: 4. Publish →
                  </button>
                )}
              </div>
            )}
            <button className="btn btn-gold" style={{ width: '100%' }} onClick={handleDownloadCanvasPng}>
              <Download size={14} /> Download 1280×720 PNG (Local Backup)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
