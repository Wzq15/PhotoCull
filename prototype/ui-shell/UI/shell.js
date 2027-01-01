'use strict';

const $ = (id) => document.getElementById(id);
const all = (sel) => [...document.querySelectorAll(sel)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function postHost(payload) {
  try {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage(payload);
    }
  } catch {
    // Standalone browser preview fallback
  }
}

/* ==================== MOCK PHOTO SVG GENERATOR (100% OFFLINE) ==================== */
function makeSceneSvg(scene) {
  const { bg1, bg2, accent, title, tag, kind, sharp, blinkIdx } = scene;
  let art = '';
  if (kind === 'portrait') {
    const people = [
      { cx: 245, cy: 205, r: 44, shirt: '#34495e', blink: blinkIdx === 0 },
      { cx: 450, cy: 192, r: 48, shirt: '#2f5d62', blink: blinkIdx === 1 },
      { cx: 655, cy: 208, r: 43, shirt: '#5c4b51', blink: blinkIdx === 2 }
    ];
    art += `<ellipse cx="450" cy="495" rx="340" ry="70" fill="rgba(0,0,0,0.28)"/>`;
    for (const p of people) {
      art += `<path d="M${p.cx - 72},540 C${p.cx - 68},330 ${p.cx + 68},330 ${p.cx + 72},540 Z" fill="${p.shirt}"/>`;
      art += `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="#e6c3a5"/>`;
      art += `<path d="M${p.cx - p.r},${p.cy - 8} C${p.cx - p.r},${p.cy - 54} ${p.cx + p.r},${p.cy - 54} ${p.cx + p.r},${p.cy - 6} C${p.cx + 18},${p.cy - 28} ${p.cx - 18},${p.cy - 28} ${p.cx - p.r},${p.cy - 8} Z" fill="#262220"/>`;
      const ey = p.cy - 4;
      if (p.blink) {
        art += `<path d="M${p.cx - 21},${ey} Q${p.cx - 13},${ey + 6} ${p.cx - 5},${ey}" stroke="#222" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
        art += `<path d="M${p.cx + 5},${ey} Q${p.cx + 13},${ey + 6} ${p.cx + 21},${ey}" stroke="#222" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
      } else {
        art += `<circle cx="${p.cx - 14}" cy="${ey}" r="4.5" fill="#1b1b1b"/><circle cx="${p.cx - 12.5}" cy="${ey - 1.5}" r="1.4" fill="#fff"/>`;
        art += `<circle cx="${p.cx + 14}" cy="${ey}" r="4.5" fill="#1b1b1b"/><circle cx="${p.cx + 15.5}" cy="${ey - 1.5}" r="1.4" fill="#fff"/>`;
      }
      art += `<path d="M${p.cx - 13},${p.cy + 18} Q${p.cx},${p.cy + 28} ${p.cx + 13},${p.cy + 18}" stroke="#8d5543" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
    }
  } else if (kind === 'stage') {
    art += `<polygon points="180,0 320,0 520,560 40,560" fill="${accent}" opacity="0.22"/>`;
    art += `<polygon points="580,0 720,0 860,560 390,560" fill="#ffffff" opacity="0.12"/>`;
    art += `<rect x="0" y="420" width="900" height="180" fill="#12141a" opacity="0.72"/>`;
    art += `<circle cx="450" cy="220" r="46" fill="#ebcaac"/>`;
    art += `<path d="M365,470 C376,300 524,300 535,470 Z" fill="#1e2738"/>`;
    art += `<circle cx="435" cy="216" r="4.5" fill="#151515"/><circle cx="465" cy="216" r="4.5" fill="#151515"/>`;
    art += `<rect x="444" y="255" width="12" height="165" rx="4" fill="#9ea7b8"/>`;
    art += `<circle cx="450" cy="252" r="10" fill="#cfd6e3"/>`;
  } else {
    art += `<circle cx="650" cy="145" r="78" fill="${accent}" opacity="0.78"/>`;
    art += `<path d="M0,440 L240,245 L430,375 L645,195 L900,395 L900,600 L0,600 Z" fill="#1e232c" opacity="0.86"/>`;
    art += `<path d="M0,490 L310,335 L520,455 L740,305 L900,435 L900,600 L0,600 Z" fill="#12161c"/>`;
  }

  const focusChart = sharp
    ? `<g opacity="0.32" stroke="#ffffff" stroke-width="1" fill="none"><circle cx="450" cy="210" r="72" stroke-dasharray="4 4"/><line x1="436" y1="210" x2="464" y2="210"/><line x1="450" y1="196" x2="450" y2="224"/></g>`
    : `<g opacity="0.38" fill="#ffb86b"><text x="450" y="546" text-anchor="middle" font-size="18" font-family="Segoe UI, sans-serif">模拟轻微失焦样本</text></g>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
      ${sharp ? '' : '<filter id="blur"><feGaussianBlur stdDeviation="2.6"/></filter>'}
    </defs>
    <rect width="900" height="600" fill="url(#g)"/>
    <g ${sharp ? '' : 'filter="url(#blur)"'}>${art}</g>
    ${focusChart}
    <g opacity="0.52" font-family="Consolas, monospace" font-size="15" fill="#ffffff">
      <text x="24" y="576">${esc(title)} · ${esc(tag)}</text>
    </g>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* ==================== FICTIONAL DEMO SHOOTS ==================== */
const CAT_COLORS = ['#eb6868', '#e9ab42', '#4abe91', '#5e9fff', '#b68ae9', '#ec7eb5', '#52c7d8', '#98c379'];

const DEMO_FOLDERS = [
  {
    id: 'event-sd',
    name: 'SD卡 · 晚会活动连拍',
    desc: '10 组虚构样片：含 RAW+JPG 配对、机内标星、XMP 评分冲突与合影闭眼复核样本',
    categories: [
      { id: 'c1', name: '开场节目', color: '#5e9fff' },
      { id: 'c2', name: '主讲嘉宾', color: '#4abe91' },
      { id: 'c3', name: '台下合影', color: '#e9ab42' },
      { id: 'c4', name: '备用候补', color: '#b68ae9' }
    ],
    shots: [
      {
        id: 's01', name: 'IMG_0081', dir: 'DCIM/100EVENT',
        members: ['IMG_0081.CR3 (28.4 MB)', 'IMG_0081.JPG (6.1 MB)', 'IMG_0081.xmp (4 KB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '6000×4000',
        exif: { camera: 'Canon EOS R6 II', lens: 'RF 70-200mm f/2.8', focal: '135mm', ap: 'f/2.8', sh: '1/640s', iso: 'ISO 800', time: '19:12:04' },
        sources: { cameraExif: 4, rawXmp: 4, jpgExif: 4, sidecarXmp: 4 },
        localStars: null, flag: 'pick', catId: 'c1', group: '连拍组 #1（开场）',
        aiBest: true,
        faces: [{ x: 43, y: 26, w: 14, h: 22, blink: false, label: '主体清晰 · 98%' }],
        scene: { bg1: '#1a2742', bg2: '#0f131c', accent: '#4d94ff', title: 'IMG_0081', tag: '开场追光', kind: 'stage', sharp: true }
      },
      {
        id: 's02', name: 'IMG_0082', dir: 'DCIM/100EVENT',
        members: ['IMG_0082.CR3 (28.9 MB)', 'IMG_0082.JPG (6.3 MB)', 'IMG_0082.xmp (5 KB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '完整解码', decodeLevel: 'full', dims: '6000×4000',
        exif: { camera: 'Canon EOS R6 II', lens: 'RF 70-200mm f/2.8', focal: '135mm', ap: 'f/2.8', sh: '1/640s', iso: 'ISO 800', time: '19:12:05' },
        sources: { cameraExif: 3, rawXmp: 3, jpgExif: 3, sidecarXmp: 5 },
        localStars: null, flag: 'maybe', catId: 'c1', group: '连拍组 #1（开场）',
        aiBest: false,
        faces: [{ x: 43, y: 26, w: 14, h: 22, blink: false, label: '表情自然 · 94%' }],
        scene: { bg1: '#233152', bg2: '#111520', accent: '#6fb3ff', title: 'IMG_0082', tag: '评分冲突样本', kind: 'stage', sharp: true }
      },
      {
        id: 's03', name: 'IMG_0083', dir: 'DCIM/100EVENT',
        members: ['IMG_0083.CR3 (27.8 MB)', 'IMG_0083.JPG (5.8 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '低清预览提示', decodeLevel: 'low', dims: '1600×1066 预览',
        exif: { camera: 'Canon EOS R6 II', lens: 'RF 70-200mm f/2.8', focal: '135mm', ap: 'f/2.8', sh: '1/320s', iso: 'ISO 800', time: '19:12:06' },
        sources: { cameraExif: 0, rawXmp: null, jpgExif: 0, sidecarXmp: null },
        localStars: null, flag: 'reject', catId: '', group: '连拍组 #1（开场）',
        aiBest: false,
        faces: [{ x: 43, y: 26, w: 14, h: 22, blink: false, label: '疑似轻微失焦' }],
        scene: { bg1: '#2a2233', bg2: '#121018', accent: '#b876ff', title: 'IMG_0083', tag: '快门偏慢', kind: 'stage', sharp: false }
      },
      {
        id: 's04', name: 'DSC_4101', dir: 'DCIM/101GROUP',
        members: ['DSC_4101.NEF (32.1 MB)', 'DSC_4101.JPG (7.0 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '完整解码', decodeLevel: 'full', dims: '6048×4024',
        exif: { camera: 'Nikon Z6 III', lens: 'Z 50mm f/1.8 S', focal: '50mm', ap: 'f/4.0', sh: '1/250s', iso: 'ISO 400', time: '19:45:12' },
        sources: { cameraExif: 5, rawXmp: 5, jpgExif: 5, sidecarXmp: null },
        localStars: null, flag: 'pick', catId: 'c3', group: '合影组 #2（三人合影）',
        aiBest: true,
        faces: [
          { x: 21, y: 25, w: 13, h: 20, blink: false, label: '人脸 #1 · 睁眼' },
          { x: 43, y: 22, w: 14, h: 22, blink: false, label: '人脸 #2 · 睁眼' },
          { x: 66, y: 25, w: 13, h: 20, blink: false, label: '人脸 #3 · 睁眼' }
        ],
        scene: { bg1: '#22363c', bg2: '#11181c', accent: '#4abe91', title: 'DSC_4101', tag: '全员睁眼', kind: 'portrait', sharp: true, blinkIdx: -1 }
      },
      {
        id: 's05', name: 'DSC_4102', dir: 'DCIM/101GROUP',
        members: ['DSC_4102.NEF (31.9 MB)', 'DSC_4102.JPG (6.9 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '6048×4024',
        exif: { camera: 'Nikon Z6 III', lens: 'Z 50mm f/1.8 S', focal: '50mm', ap: 'f/4.0', sh: '1/250s', iso: 'ISO 400', time: '19:45:13' },
        sources: { cameraExif: 3, rawXmp: 3, jpgExif: 3, sidecarXmp: null },
        localStars: null, flag: 'unrated', catId: 'c3', group: '合影组 #2（三人合影）',
        aiBest: false,
        faces: [
          { x: 21, y: 25, w: 13, h: 20, blink: false, label: '人脸 #1 · 清晰' },
          { x: 43, y: 22, w: 14, h: 22, blink: true, label: '人脸 #2 · 疑似闭眼（点击复核）' },
          { x: 66, y: 25, w: 13, h: 20, blink: false, label: '人脸 #3 · 清晰' }
        ],
        scene: { bg1: '#26383e', bg2: '#131a1f', accent: '#e9ab42', title: 'DSC_4102', tag: '中间人物闭眼', kind: 'portrait', sharp: true, blinkIdx: 1 }
      },
      {
        id: 's06', name: 'DSC_4103', dir: 'DCIM/101GROUP',
        members: ['DSC_4103.NEF (32.4 MB)', 'DSC_4103.DNG (26.0 MB)', 'DSC_4103.JPG (6.8 MB)'],
        pairType: '多RAW歧义', ambiguous: true,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '6048×4024',
        exif: { camera: 'Nikon Z6 III', lens: 'Z 50mm f/1.8 S', focal: '50mm', ap: 'f/4.0', sh: '1/250s', iso: 'ISO 400', time: '19:45:14' },
        sources: { cameraExif: 2, rawXmp: null, jpgExif: 4, sidecarXmp: null },
        localStars: null, flag: 'maybe', catId: '', group: '合影组 #2（三人合影）',
        aiBest: false,
        faces: [
          { x: 21, y: 25, w: 13, h: 20, blink: false, label: '人脸 #1 · 清晰' },
          { x: 43, y: 22, w: 14, h: 22, blink: false, label: '人脸 #2 · 清晰' },
          { x: 66, y: 25, w: 13, h: 20, blink: true, label: '人脸 #3 · 疑似眨眼' }
        ],
        scene: { bg1: '#2c3342', bg2: '#14171f', accent: '#eb6868', title: 'DSC_4103', tag: '同名 NEF+DNG 歧义', kind: 'portrait', sharp: true, blinkIdx: 2 }
      },
      {
        id: 's07', name: 'ARW_9014', dir: 'DCIM/102KEYNOTE',
        members: ['ARW_9014.ARW (41.2 MB)'],
        pairType: '单 RAW', ambiguous: false,
        decode: '完整解码', decodeLevel: 'full', dims: '7008×4672',
        exif: { camera: 'Sony A7 IV', lens: 'FE 85mm f/1.4 GM', focal: '85mm', ap: 'f/1.8', sh: '1/1000s', iso: 'ISO 500', time: '20:10:33' },
        sources: { cameraExif: 4, rawXmp: 4, jpgExif: null, sidecarXmp: null },
        localStars: 5, flag: 'pick', catId: 'c2', group: '演讲组 #3（特写）',
        aiBest: true,
        faces: [{ x: 43, y: 26, w: 14, h: 22, blink: false, label: '眼部合焦 · 99%' }],
        scene: { bg1: '#2f263e', bg2: '#14121b', accent: '#e3b341', title: 'ARW_9014', tag: '单 RAW 嘉宾特写', kind: 'stage', sharp: true }
      },
      {
        id: 's08', name: 'ARW_9015', dir: 'DCIM/102KEYNOTE',
        members: ['ARW_9015.ARW (40.8 MB)'],
        pairType: '单 RAW', ambiguous: false,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '7008×4672',
        exif: { camera: 'Sony A7 IV', lens: 'FE 85mm f/1.4 GM', focal: '85mm', ap: 'f/1.8', sh: '1/1000s', iso: 'ISO 500', time: '20:10:34' },
        sources: { cameraExif: 0, rawXmp: null, jpgExif: null, sidecarXmp: null },
        localStars: null, flag: 'unrated', catId: 'c2', group: '演讲组 #3（特写）',
        aiBest: false,
        faces: [{ x: 43, y: 26, w: 14, h: 22, blink: false, label: '眼神偏移' }],
        scene: { bg1: '#292238', bg2: '#12101a', accent: '#79b8ff', title: 'ARW_9015', tag: '未筛选连拍', kind: 'stage', sharp: true }
      },
      {
        id: 's09', name: 'DSCF2208', dir: 'DCIM/103SCENE',
        members: ['DSCF2208.RAF (52.0 MB)', 'DSCF2208.JPG (8.2 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '7728×5152',
        exif: { camera: 'FUJIFILM X-T5', lens: 'XF 23mm f/1.4 R', focal: '23mm', ap: 'f/5.6', sh: '1/160s', iso: 'ISO 200', time: '20:32:18' },
        sources: { cameraExif: 3, rawXmp: null, jpgExif: 3, sidecarXmp: null },
        localStars: null, flag: 'unrated', catId: 'c4', group: '空镜组 #4',
        aiBest: true,
        faces: [],
        scene: { bg1: '#1d3448', bg2: '#0f1822', accent: '#f39c4d', title: 'DSCF2208', tag: '场馆远景', kind: 'landscape', sharp: true }
      },
      {
        id: 's10', name: 'DSCF2209', dir: 'DCIM/103SCENE',
        members: ['DSCF2209.JPG (920 KB)'],
        pairType: '仅 JPG', ambiguous: false,
        decode: '原图直出', decodeLevel: 'full', dims: '3840×2560',
        exif: { camera: 'FUJIFILM X-T5', lens: 'XF 23mm f/1.4 R', focal: '23mm', ap: 'f/5.6', sh: '1/80s', iso: 'ISO 200', time: '20:32:20' },
        sources: { cameraExif: 0, rawXmp: null, jpgExif: 0, sidecarXmp: null },
        localStars: null, flag: 'unrated', catId: '', group: '空镜组 #4',
        aiBest: false,
        faces: [],
        scene: { bg1: '#28323e', bg2: '#13161b', accent: '#52c7d8', title: 'DSCF2209', tag: '920 KB 小文件示例', kind: 'landscape', sharp: false }
      }
    ]
  },
  {
    id: 'portrait-reader',
    name: '读卡器 · 外拍人像精选',
    desc: '6 组外拍样片：重点体验双图同步缩放对比与 AI 闭眼定位',
    categories: [
      { id: 'p1', name: '精修交付', color: '#3fb950' },
      { id: 'p2', name: '表情待定', color: '#e9ab42' },
      { id: 'p3', name: '花絮纪实', color: '#5e9fff' }
    ],
    shots: [
      {
        id: 'p01', name: 'PORT_011', dir: 'DCIM/200OUTDOOR',
        members: ['PORT_011.CR3 (31.0 MB)', 'PORT_011.JPG (7.2 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '完整解码', decodeLevel: 'full', dims: '6000×4000',
        exif: { camera: 'Canon EOS R5', lens: 'RF 85mm f/1.2L', focal: '85mm', ap: 'f/1.4', sh: '1/2000s', iso: 'ISO 100', time: '16:22:10' },
        sources: { cameraExif: 5, rawXmp: 5, jpgExif: 5, sidecarXmp: null },
        localStars: null, flag: 'pick', catId: 'p1', group: '连拍组 #1（夕阳人像）',
        aiBest: true,
        faces: [
          { x: 21, y: 25, w: 13, h: 20, blink: false, label: '人脸 #1 · 锐利' },
          { x: 43, y: 22, w: 14, h: 22, blink: false, label: '人脸 #2 · 锐利' },
          { x: 66, y: 25, w: 13, h: 20, blink: false, label: '人脸 #3 · 锐利' }
        ],
        scene: { bg1: '#4a3128', bg2: '#1a1412', accent: '#f0a85a', title: 'PORT_011', tag: '逆光最佳帧', kind: 'portrait', sharp: true, blinkIdx: -1 }
      },
      {
        id: 'p02', name: 'PORT_012', dir: 'DCIM/200OUTDOOR',
        members: ['PORT_012.CR3 (30.8 MB)', 'PORT_012.JPG (7.1 MB)'],
        pairType: 'RAW+JPG', ambiguous: false,
        decode: '内嵌预览', decodeLevel: 'preview', dims: '6000×4000',
        exif: { camera: 'Canon EOS R5', lens: 'RF 85mm f/1.2L', focal: '85mm', ap: 'f/1.4', sh: '1/2000s', iso: 'ISO 100', time: '16:22:11' },
        sources: { cameraExif: 4, rawXmp: 4, jpgExif: 4, sidecarXmp: 2 },
        localStars: null, flag: 'maybe', catId: 'p2', group: '连拍组 #1（夕阳人像）',
        aiBest: false,
        faces: [
          { x: 21, y: 25, w: 13, h: 20, blink: true, label: '人脸 #1 · 疑似眨眼' },
          { x: 43, y: 22, w: 14, h: 22, blink: false, label: '人脸 #2 · 清晰' },
          { x: 66, y: 25, w: 13, h: 20, blink: false, label: '人脸 #3 · 清晰' }
        ],
        scene: { bg1: '#4e352b', bg2: '#1c1513', accent: '#f2b86b', title: 'PORT_012', tag: '左1疑似眨眼', kind: 'portrait', sharp: true, blinkIdx: 0 }
      },
      {
        id: 'p03', name: 'PORT_013', dir: 'DCIM/200OUTDOOR',
        members: ['PORT_013.CR3 (31.4 MB)'],
        pairType: '单 RAW', ambiguous: false,
        decode: '低清预览提示', decodeLevel: 'low', dims: '1600×1066 预览',
        exif: { camera: 'Canon EOS R5', lens: 'RF 85mm f/1.2L', focal: '85mm', ap: 'f/1.4', sh: '1/1600s', iso: 'ISO 100', time: '16:22:12' },
        sources: { cameraExif: 0, rawXmp: null, jpgExif: null, sidecarXmp: null },
        localStars: null, flag: 'unrated', catId: '', group: '连拍组 #1（夕阳人像）',
        aiBest: false,
        faces: [],
        scene: { bg1: '#3a2b25', bg2: '#171210', accent: '#d29922', title: 'PORT_013', tag: '跑焦样本', kind: 'portrait', sharp: false, blinkIdx: -1 }
      },
      {
        id: 'p04', name: 'LAND_090', dir: 'DCIM/201SCENIC',
        members: ['LAND_090.DNG (38.5 MB)', 'LAND_090.xmp (6 KB)'],
        pairType: '单 RAW', ambiguous: false,
        decode: '完整解码', decodeLevel: 'full', dims: '6000×4000',
        exif: { camera: 'Leica Q3', lens: 'Summilux 28mm f/1.7', focal: '28mm', ap: 'f/8.0', sh: '1/500s', iso: 'ISO 100', time: '17:40:02' },
        sources: { cameraExif: 4, rawXmp: null, jpgExif: null, sidecarXmp: 4 },
        localStars: null, flag: 'pick', catId: 'p3', group: '环境组 #2',
        aiBest: true,
        faces: [],
        scene: { bg1: '#23364a', bg2: '#101923', accent: '#f08b49', title: 'LAND_090', tag: '日落环境空镜', kind: 'landscape', sharp: true }
      }
    ]
  }
];

/* ==================== APPLICATION STATE ==================== */
const DEFAULT_SETTINGS = {
  theme: 'dark',
  cullMode: 'four',         // 'four' | 'pick'
  autoAdvance: true,
  wheelAction: 'zoom',      // 'zoom' | 'nav'
  zoomAnchor: 'cursor',     // 'cursor' | 'center'
  syncCompare: true,
  edgeReveal: true,
  catShortcutScheme: 'direct', // 'direct' | 'alt' | 'ctrl' | 'fn'
  rawStrategy: 'embedded',  // 'embedded' | 'auto-full'
  showConflictHint: true,
  aiDefault: false,
  aiDevice: 'auto',         // 'auto' | 'npu' | 'gpu' | 'cpu'
  showHud: true,
  showFilmstrip: true,
  railExpanded: true,
  aiOverlayFaces: true,
  aiOverlayBlink: true,
  aiOverlayBadge: true,
  cardWidth: 224
};

let settings = { ...DEFAULT_SETTINGS };
let folderIndex = 0;
let cats = [];
let shots = [];
let undoStack = [];

let viewMode = 'gallery';   // 'gallery' | 'loupe' | 'compare'
let immersive = false;
let leftOpen = true;
let rightOpen = true;
let aiEnabled = false;

let filterFlag = 'all';     // 'all' | 'cameraStar' | 'unrated' | 'pick' | 'maybe' | 'reject' | 'conflict'
let filterCat = '';
let filterOrigin = 'all';   // 'all' | 'camera' | 'sidecar' | 'local'
let filterMinStars = 0;
let filterGroup = '';

let currentId = '';
let pinnedId = '';
let zoom = 1;
let panX = 0;
let panY = 0;

let toastTimer = null;
let badgeTimer = null;
let settingsTab = 'general';

/* ==================== HELPERS ==================== */
function loadDemoFolder(idx) {
  folderIndex = idx;
  const src = DEMO_FOLDERS[idx];
  cats = src.categories.map((c) => ({ ...c }));
  shots = src.shots.map((s) => ({
    ...s,
    sources: { ...s.sources },
    exif: { ...s.exif },
    members: [...s.members],
    faces: s.faces.map((f) => ({ ...f })),
    dataUrl: makeSceneSvg(s.scene)
  }));
  undoStack = [];
  filterFlag = 'all';
  filterCat = '';
  filterOrigin = 'all';
  filterMinStars = 0;
  filterGroup = '';
  currentId = shots[0]?.id || '';
  pinnedId = shots[0]?.id || '';
  resetViewport();
  $('folderLabel').textContent = src.name;
  renderAll();
  toast('已切换到模拟目录：' + src.name);
}

function getEffectiveStars(s, from = 'all') {
  if (from === 'local') return s.localStars ?? 0;
  if (from === 'sidecar') return s.sources.sidecarXmp ?? 0;
  if (from === 'camera') {
    return s.sources.cameraExif ?? s.sources.rawXmp ?? s.sources.jpgExif ?? 0;
  }
  return s.localStars ?? s.sources.sidecarXmp ?? s.sources.cameraExif ?? s.sources.rawXmp ?? s.sources.jpgExif ?? 0;
}

function hasStarConflict(s) {
  const vals = [s.sources.cameraExif, s.sources.rawXmp, s.sources.jpgExif, s.sources.sidecarXmp]
    .filter((v) => typeof v === 'number' && v > 0);
  return new Set(vals).size > 1;
}

function getCategory(catId) {
  return cats.find((c) => c.id === catId) || null;
}

function isExportable(s) {
  if (settings.cullMode === 'pick') {
    return s.flag === 'pick' || Boolean(s.catId);
  }
  return s.flag === 'pick';
}

function getVisibleShots() {
  return shots.filter((s) => {
    if (filterFlag === 'cameraStar' && getEffectiveStars(s, 'camera') <= 0) return false;
    if (filterFlag === 'unrated' && s.flag !== 'unrated') return false;
    if (filterFlag === 'pick' && s.flag !== 'pick') return false;
    if (filterFlag === 'maybe' && s.flag !== 'maybe') return false;
    if (filterFlag === 'reject' && s.flag !== 'reject') return false;
    if (filterFlag === 'conflict' && !hasStarConflict(s)) return false;
    if (filterCat && s.catId !== filterCat) return false;
    if (filterGroup && s.group !== filterGroup) return false;
    if (filterOrigin !== 'all' && getEffectiveStars(s, filterOrigin) <= 0) return false;
    if (filterMinStars > 0 && getEffectiveStars(s, filterOrigin) < filterMinStars) return false;
    return true;
  });
}

function getCurrentShot(visible) {
  const found = visible.find((s) => s.id === currentId);
  if (found) return found;
  if (visible.length) {
    currentId = visible[0].id;
    return visible[0];
  }
  return null;
}

function resetViewport() {
  zoom = 1;
  panX = 0;
  panY = 0;
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function flashFeedback(text, color = '') {
  const el = $('feedbackBadge');
  el.textContent = text;
  el.style.borderColor = color || 'rgba(255,255,255,0.2)';
  el.classList.add('show');
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => el.classList.remove('show'), 900);
}

function pulseButton(selector) {
  const btn = document.querySelector(selector);
  if (!btn) return;
  btn.classList.add('pulse');
  setTimeout(() => btn.classList.remove('pulse'), 240);
}

function pushUndo(shot) {
  undoStack.push({
    id: shot.id,
    flag: shot.flag,
    localStars: shot.localStars,
    catId: shot.catId
  });
  if (undoStack.length > 60) undoStack.shift();
}

function doUndo() {
  const prev = undoStack.pop();
  if (!prev) return;
  const s = shots.find((x) => x.id === prev.id);
  if (s) {
    s.flag = prev.flag;
    s.localStars = prev.localStars;
    s.catId = prev.catId;
    currentId = s.id;
    flashFeedback('已撤销上一步操作');
    renderAll();
  }
}

function advanceIfNeeded(visible) {
  if (!settings.autoAdvance || visible.length <= 1) return;
  const idx = visible.findIndex((s) => s.id === currentId);
  if (idx >= 0 && idx + 1 < visible.length) {
    const next = visible[idx + 1];
    if (viewMode === 'compare' && next.id === pinnedId && idx + 2 < visible.length) {
      currentId = visible[idx + 2].id;
    } else if (viewMode !== 'compare' || next.id !== pinnedId) {
      currentId = next.id;
    }
    resetViewport();
  }
}

function setFlag(flag) {
  const visible = getVisibleShots();
  const s = getCurrentShot(visible);
  if (!s) return;
  pushUndo(s);
  s.flag = s.flag === flag ? 'unrated' : flag;
  const map = {
    pick: ['已标记：保留', 'var(--c-pick)'],
    maybe: ['已标记：待定', 'var(--c-maybe)'],
    reject: ['已标记：淘汰（不删原片）', 'var(--c-reject)'],
    unrated: ['已清除标记', '']
  };
  const [label, col] = map[s.flag];
  flashFeedback(label, col);
  pulseButton(`.flag-btn.${flag}`);
  if (s.flag !== 'unrated') advanceIfNeeded(visible);
  renderAll();
}

function setLocalStars(n) {
  const visible = getVisibleShots();
  const s = getCurrentShot(visible);
  if (!s) return;
  pushUndo(s);
  s.localStars = n === 0 ? 0 : n;
  flashFeedback(n === 0 ? '已清除本地评分（原片星级保留）' : `本地评分：${'★'.repeat(n)}`, 'var(--c-star)');
  if (n > 0) advanceIfNeeded(visible);
  renderAll();
}

function toggleCategory(catId) {
  const visible = getVisibleShots();
  const s = getCurrentShot(visible);
  if (!s) return;
  const cat = getCategory(catId);
  if (!cat) return;
  pushUndo(s);
  if (s.catId === catId) {
    s.catId = '';
    flashFeedback('已移出分类：' + cat.name);
  } else {
    s.catId = catId;
    if (settings.cullMode === 'pick') s.flag = 'pick';
    flashFeedback('已归入分类：' + cat.name, cat.color);
    advanceIfNeeded(visible);
  }
  renderAll();
}

function stepPhoto(delta) {
  const visible = getVisibleShots();
  if (!visible.length) return;
  let idx = visible.findIndex((s) => s.id === currentId);
  if (idx < 0) idx = 0;
  let tries = 0;
  do {
    idx = (idx + delta + visible.length) % visible.length;
    tries++;
  } while (viewMode === 'compare' && visible[idx].id === pinnedId && visible.length > 1 && tries < visible.length);
  currentId = visible[idx].id;
  resetViewport();
  renderAll();
}

function setView(next) {
  const visible = getVisibleShots();
  if (next === 'compare') {
    if (visible.length < 2) {
      toast('当前筛选结果不足 2 张，无法进入并排对比');
      return;
    }
    const cur = getCurrentShot(visible);
    pinnedId = cur.id;
    const alt = visible.find((s) => s.id !== pinnedId);
    currentId = alt.id;
  }
  viewMode = next;
  resetViewport();
  renderAll();
}

function toggleImmersive(force) {
  immersive = typeof force === 'boolean' ? force : !immersive;
  $('app').classList.toggle('immersive', immersive);
  if (immersive && viewMode === 'gallery') {
    viewMode = 'loupe';
  }
  postHost({ type: 'full', on: immersive });
  renderAll();
}

function shortcutLabel(index) {
  const n = (index + 1) % 10;
  switch (settings.catShortcutScheme) {
    case 'alt': return `Alt+${n}`;
    case 'ctrl': return `Ctrl+${n}`;
    case 'fn': return `F${index + 1}`;
    default: return String(n);
  }
}

/* ==================== RENDERING ==================== */
function renderAll() {
  document.documentElement.dataset.theme = settings.theme;
  postHost({ type: 'theme', value: settings.theme });

  const visible = getVisibleShots();
  const current = getCurrentShot(visible);

  // Topbar active states
  all('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === viewMode));
  $('btnToggleLeft').classList.toggle('active', leftOpen);
  $('btnToggleRight').classList.toggle('active', rightOpen);
  $('leftPanel').classList.toggle('collapsed', !leftOpen);
  $('rightPanel').classList.toggle('collapsed', !rightOpen);

  $('btnAiMaster').classList.toggle('on', aiEnabled);
  $('aiMasterLabel').textContent = aiEnabled ? '本地 AI：开' : '本地 AI：关';

  $('btnUndo').disabled = undoStack.length === 0;
  $('undoCount').textContent = String(undoStack.length);

  const exportCount = shots.filter(isExportable).length;
  $('btnExport').textContent = `导出入选 (${exportCount})`;

  renderFilterStrip();
  renderSidebar(current);
  renderCompareBar(visible, current);
  renderStage(visible, current);
  renderFloatRail(current);
  renderCullBar(current);
  renderFilmstrip(visible, current);
  renderInspector(current);
  renderStatusBar(visible, current);
}

function renderFilterStrip() {
  const counts = {
    all: shots.length,
    cameraStar: shots.filter((s) => getEffectiveStars(s, 'camera') > 0).length,
    unrated: shots.filter((s) => s.flag === 'unrated').length,
    pick: shots.filter((s) => s.flag === 'pick').length,
    maybe: shots.filter((s) => s.flag === 'maybe').length,
    reject: shots.filter((s) => s.flag === 'reject').length,
    conflict: shots.filter(hasStarConflict).length
  };

  const pills = [
    ['all', '全部', ''],
    ['cameraStar', '机内标星', 'star'],
    ['unrated', '未筛', 'unrated'],
    ['pick', settings.cullMode === 'pick' ? '已入选' : '保留', 'pick']
  ];
  if (settings.cullMode === 'four') {
    pills.push(['maybe', '待定', 'maybe'], ['reject', '淘汰', 'reject']);
  }
  pills.push(['conflict', '评分冲突', 'conflict']);

  $('filterPills').innerHTML = pills.map(([k, label, dot]) => `
    <button type="button" class="pill-btn ${filterFlag === k ? 'active' : ''}" data-filter-flag="${k}">
      ${dot ? `<i class="dot ${dot}"></i>` : ''}
      <span>${label}</span>
      <span class="cnt">${counts[k]}</span>
    </button>
  `).join('');

  const reviewed = shots.filter((s) => s.flag !== 'unrated' || Boolean(s.catId)).length;
  const pct = shots.length ? Math.round((reviewed / shots.length) * 100) : 0;
  $('progressLabel').textContent = `已处理 ${reviewed} / ${shots.length} (${pct}%)`;
  $('progressFill').style.width = pct + '%';
}

function renderSidebar(current) {
  all('#cullModeSeg .seg-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.cullmode === settings.cullMode)
  );

  $('catList').innerHTML = cats.map((c, idx) => {
    const cnt = shots.filter((s) => s.catId === c.id).length;
    const assigned = current && current.catId === c.id;
    return `
      <div class="cat-row">
        <button type="button" class="nav-row ${filterCat === c.id ? 'active' : ''}" data-filter-cat="${c.id}">
          <span class="nav-l">
            <i class="dot" style="background:${c.color}"></i>
            <span class="truncate">${esc(c.name)}</span>
          </span>
          <span class="nav-k">${shortcutLabel(idx)}</span>
          <span class="num">${cnt}</span>
        </button>
        <button type="button" class="btn cat-assign ${assigned ? 'on' : ''}" data-assign-cat="${c.id}" title="将当前照片归入「${esc(c.name)}」">
          ${assigned ? '✓' : '＋'}
        </button>
      </div>
    `;
  }).join('');

  const origins = [
    ['all', '全部来源', shots.length],
    ['camera', '机内原星', shots.filter((s) => getEffectiveStars(s, 'camera') > 0).length],
    ['sidecar', 'XMP 旁车', shots.filter((s) => getEffectiveStars(s, 'sidecar') > 0).length],
    ['local', '本地改星', shots.filter((s) => getEffectiveStars(s, 'local') > 0).length]
  ];
  $('originList').innerHTML = origins.map(([k, name, cnt]) => `
    <button type="button" class="nav-row ${filterOrigin === k ? 'active' : ''}" data-origin="${k}">
      <span class="nav-l"><span class="truncate">${name}</span></span>
      <span class="num">${cnt}</span>
    </button>
  `).join('');

  $('starFilterTag').textContent = filterMinStars ? `${filterMinStars}★ 及以上` : '不限';
  $('minStarRow').innerHTML = [0, 1, 2, 3, 4, 5].map((n) => `
    <button type="button" class="star-chip ${filterMinStars === n ? 'active' : ''}" data-minstar="${n}">
      ${n === 0 ? '不限' : n + '★'}
    </button>
  `).join('');

  $('aiSideState').textContent = aiEnabled ? '已开启' : '已关闭';
  if (!aiEnabled) {
    $('aiSideBody').innerHTML = `
      <p class="ai-off-hint">本地 AI 当前处于关闭状态，主界面无任何分析干扰。开启后可体验连拍分组与闭眼复核框。</p>
      <button type="button" class="btn xs" data-cmd="toggleAi">开启本地 AI 演示</button>
    `;
  } else {
    const groups = [...new Set(shots.map((s) => s.group))];
    $('aiSideBody').innerHTML = `
      <div class="nav-list">
        <button type="button" class="nav-row ${!filterGroup ? 'active' : ''}" data-group="">
          <span class="nav-l"><span class="truncate">全部连拍分组</span></span>
          <span class="num">${shots.length}</span>
        </button>
        ${groups.map((g) => `
          <button type="button" class="nav-row ${filterGroup === g ? 'active' : ''}" data-group="${esc(g)}">
            <span class="nav-l"><span class="truncate">${esc(g)}</span></span>
            <span class="num">${shots.filter((s) => s.group === g).length}</span>
          </button>
        `).join('')}
      </div>
      <div class="ai-check-row">
        <span>显示人脸定位框</span>
        <button type="button" class="switch ${settings.aiOverlayFaces ? 'on' : ''}" data-toggle="aiOverlayFaces"></button>
      </div>
      <div class="ai-check-row">
        <span>高亮疑似闭眼复核</span>
        <button type="button" class="switch ${settings.aiOverlayBlink ? 'on' : ''}" data-toggle="aiOverlayBlink"></button>
      </div>
      <div class="ai-check-row">
        <span>显示组内清晰建议</span>
        <button type="button" class="switch ${settings.aiOverlayBadge ? 'on' : ''}" data-toggle="aiOverlayBadge"></button>
      </div>
    `;
  }
}

function renderCompareBar(visible, current) {
  const bar = $('compareBar');
  if (viewMode !== 'compare') {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const pinned = shots.find((s) => s.id === pinnedId) || visible[0];
  bar.innerHTML = `
    <div class="grp">
      <button type="button" class="btn xs" data-view="gallery">← 退出对比</button>
      <span class="mini-tag">锁定主图：${esc(pinned?.name || '')}</span>
      <span class="mini-tag">候选图：${esc(current?.name || '')}</span>
    </div>
    <div class="grp">
      <button type="button" class="btn xs" data-cmd="promoteCandidate">将候选设为锁定主图</button>
      <button type="button" class="btn xs" data-cmd="swapCompare">左右交换</button>
      <button type="button" class="btn xs" data-cmd="prev">上一候选</button>
      <button type="button" class="btn xs" data-cmd="next">下一候选</button>
      <button type="button" class="btn xs ${settings.syncCompare ? 'active' : ''}" data-cmd="toggleSync">
        同步缩放平移：${settings.syncCompare ? '开' : '关'}
      </button>
    </div>
  `;
}

function renderStage(visible, current) {
  const stage = $('stageMain');
  if (!visible.length || !current) {
    stage.innerHTML = `
      <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--text-2);">
        <p>当前筛选条件下没有照片</p>
        <button type="button" class="btn primary" id="emptyReset">清除筛选条件</button>
      </div>
    `;
    const btn = $('emptyReset');
    if (btn) btn.onclick = resetFilters;
    return;
  }

  if (viewMode === 'gallery') {
    stage.innerHTML = `
      <div class="gallery-scroll">
        <div class="gallery-grid" style="--card-w:${settings.cardWidth}px">
          ${visible.map((s) => {
            const cat = getCategory(s.catId);
            const st = getEffectiveStars(s, 'all');
            const conf = hasStarConflict(s);
            const hasBlink = s.faces.some((f) => f.blink);
            return `
              <div class="card ${s.id === current.id ? 'selected' : ''} ${s.flag === 'reject' ? 'is-reject' : ''}" data-shot-id="${s.id}">
                <div class="card-img">
                  <img src="${s.dataUrl}" alt="${esc(s.name)}" draggable="false">
                  <div class="card-top-badges">
                    <div class="b-group">
                      <span class="tag-pill ${s.ambiguous ? 'warn' : ''}">${esc(s.pairType)}</span>
                      ${s.decodeLevel === 'low' ? '<span class="tag-pill low">低清预览</span>' : ''}
                      ${s.decodeLevel === 'full' ? '<span class="tag-pill full">高清</span>' : ''}
                      ${conf && settings.showConflictHint ? '<span class="tag-pill warn">星级冲突</span>' : ''}
                    </div>
                    <div class="b-group">
                      ${aiEnabled && settings.aiOverlayBadge && s.aiBest ? '<span class="tag-pill ai">AI 清晰候选</span>' : ''}
                      ${aiEnabled && settings.aiOverlayBlink && hasBlink ? '<span class="tag-pill warn">疑似闭眼</span>' : ''}
                    </div>
                  </div>
                  <div class="card-hover-acts">
                    <button type="button" class="hover-btn" data-quick-pick="${s.id}">保留</button>
                    <button type="button" class="hover-btn" data-quick-compare="${s.id}">对比</button>
                  </div>
                </div>
                ${cat ? `<div class="card-cat-bar" style="background:${cat.color}"></div>` : ''}
                <div class="card-meta">
                  <i class="dot ${s.flag}"></i>
                  <span class="truncate mono">${esc(s.name)}</span>
                  ${cat ? `<span class="mini-tag" style="border-color:${cat.color};color:${cat.color}">${esc(cat.name)}</span>` : ''}
                  <span class="card-stars">${st ? '★'.repeat(st) : ''}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    return;
  }

  if (viewMode === 'loupe') {
    const cat = getCategory(current.catId);
    const overlays = buildAiOverlays(current);
    stage.innerHTML = `
      <div class="panes">
        <div class="pane" id="loupePane">
          <div class="viewport-inner" style="transform:translate(${panX}px,${panY}px) scale(${zoom})">
            <div class="photo-stage">
              <img src="${current.dataUrl}" alt="${esc(current.name)}" draggable="false">
              ${overlays}
            </div>
          </div>
          ${settings.showHud ? `
            <div class="loupe-hud">
              <div class="hud-title">
                <i class="dot ${current.flag}"></i>
                <span>${esc(current.name)}</span>
                <span class="tag-pill ${current.ambiguous ? 'warn' : ''}">${esc(current.pairType)}</span>
                <span class="tag-pill ${current.decodeLevel === 'full' ? 'full' : current.decodeLevel === 'low' ? 'low' : ''}">${esc(current.decode)}</span>
                ${cat ? `<span class="tag-pill" style="background:${cat.color};color:#111">${esc(cat.name)}</span>` : ''}
              </div>
              <div class="hud-sub">${esc(current.exif.camera)} · ${esc(current.exif.focal)} · ${esc(current.exif.ap)} · ${esc(current.exif.sh)} · ${esc(current.exif.iso)}</div>
            </div>
          ` : ''}
          <button type="button" class="edge-nav prev" data-cmd="prev" title="上一张">‹</button>
          <button type="button" class="edge-nav next" data-cmd="next" title="下一张">›</button>
        </div>
      </div>
    `;
    wirePanZoom($('loupePane'));
    return;
  }

  // Compare Mode (2 panes with synchronized zoom/pan)
  const pinned = shots.find((s) => s.id === pinnedId) || visible[0];
  stage.innerHTML = `
    <div class="panes">
      <div class="pane primary-pane" id="paneLeft">
        <div class="viewport-inner" style="transform:translate(${panX}px,${panY}px) scale(${zoom})">
          <div class="photo-stage">
            <img src="${pinned.dataUrl}" alt="${esc(pinned.name)}" draggable="false">
            ${buildAiOverlays(pinned)}
          </div>
        </div>
        <div class="pane-cap">
          <i class="dot ${pinned.flag}"></i>
          <strong>锁定主图</strong>
          <span class="mono">${esc(pinned.name)}</span>
          <span class="tag-pill">${esc(pinned.decode)}</span>
        </div>
      </div>
      <div class="pane candidate-pane" id="paneRight">
        <div class="viewport-inner" style="transform:translate(${settings.syncCompare ? panX : 0}px,${settings.syncCompare ? panY : 0}px) scale(${settings.syncCompare ? zoom : 1})">
          <div class="photo-stage">
            <img src="${current.dataUrl}" alt="${esc(current.name)}" draggable="false">
            ${buildAiOverlays(current)}
          </div>
        </div>
        <div class="pane-cap">
          <i class="dot ${current.flag}"></i>
          <strong>当前候选</strong>
          <span class="mono">${esc(current.name)}</span>
          <span class="tag-pill">${esc(current.decode)}</span>
        </div>
      </div>
    </div>
  `;
  wirePanZoom($('paneLeft'));
  wirePanZoom($('paneRight'));
}

function buildAiOverlays(shot) {
  if (!aiEnabled || !shot.faces.length) return '';
  return shot.faces
    .filter((f) => (f.blink ? settings.aiOverlayBlink : settings.aiOverlayFaces))
    .map((f, idx) => `
      <div class="ai-box ${f.blink ? 'blink' : ''}" data-face-idx="${idx}"
           style="left:${f.x}%;top:${f.y}%;width:${f.w}%;height:${f.h}%"
           title="点击放大到此人脸区域">
        <span class="ai-box-tag">${esc(f.label)}</span>
      </div>
    `).join('');
}

function renderFloatRail(current) {
  const rail = $('floatRail');
  if (!current || (viewMode !== 'loupe' && !immersive)) {
    rail.classList.add('hidden');
    return;
  }
  rail.classList.remove('hidden');
  rail.classList.toggle('compact', !settings.railExpanded);
  if (!settings.railExpanded) {
    rail.innerHTML = `<button type="button" class="btn xs" data-cmd="toggleRail">◀ 悬浮分类栏</button>`;
    return;
  }
  rail.innerHTML = `
    <div class="float-rail-head">
      <span>悬浮分类栏</span>
      <button type="button" class="btn xs" data-cmd="toggleRail">收起</button>
    </div>
    ${cats.map((c, idx) => `
      <button type="button" class="rail-btn ${current.catId === c.id ? 'on' : ''}" data-assign-cat="${c.id}">
        <i class="dot" style="background:${c.color}"></i>
        <span class="truncate" style="flex:1">${esc(c.name)}</span>
        <span class="nav-k">${shortcutLabel(idx)}</span>
      </button>
    `).join('')}
  `;
}

function renderCullBar(current) {
  const bar = $('cullBar');
  if (!current) {
    bar.innerHTML = '';
    return;
  }
  const st = getEffectiveStars(current, 'all');
  const cat = getCategory(current.catId);
  const showZoom = viewMode !== 'gallery';

  bar.innerHTML = `
    <div class="cull-group">
      <button type="button" class="flag-btn pick ${current.flag === 'pick' ? 'on' : ''}" data-flag="pick">
        <i class="dot pick"></i>${settings.cullMode === 'pick' ? '入选' : '保留'}
      </button>
      ${settings.cullMode === 'four' ? `
        <button type="button" class="flag-btn maybe ${current.flag === 'maybe' ? 'on' : ''}" data-flag="maybe">
          <i class="dot maybe"></i>待定
        </button>
        <button type="button" class="flag-btn reject ${current.flag === 'reject' ? 'on' : ''}" data-flag="reject">
          <i class="dot reject"></i>淘汰
        </button>
      ` : ''}
      <div class="v-sep"></div>
      <div class="cull-group" aria-label="本地评级">
        ${[1, 2, 3, 4, 5].map((n) => `
          <button type="button" class="star-btn ${n <= st ? 'on' : ''}" data-star="${n}" title="本地评 ${n} 星">★</button>
        `).join('')}
        <button type="button" class="btn xs" data-star="0" title="清除本地评分">清星</button>
      </div>
      <div class="v-sep"></div>
      <button type="button" class="btn xs" id="btnQuickCat" title="打开分类列表">
        ${cat ? `<i class="dot" style="background:${cat.color}"></i>` : ''}
        <span>${cat ? esc(cat.name) : '未归类'}</span>
      </button>
    </div>

    <div class="cull-group">
      ${showZoom ? `
        <button type="button" class="btn xs" data-zoom-step="-0.25" title="缩小">−</button>
        <input type="range" class="zoom-slider" id="zoomRange" min="50" max="800" step="10" value="${Math.round(zoom * 100)}">
        <button type="button" class="btn xs" data-zoom-step="0.25" title="放大">＋</button>
        <span class="zoom-val">${Math.round(zoom * 100)}%</span>
        <button type="button" class="btn xs ${zoom === 1 ? 'active' : ''}" data-zoom-set="1">适应</button>
        <button type="button" class="btn xs ${zoom === 2.5 ? 'active' : ''}" data-zoom-set="2.5">1:1</button>
        <div class="v-sep"></div>
      ` : ''}
      <button type="button" class="btn xs ${settings.autoAdvance ? 'active' : ''}" data-cmd="toggleAdvance" title="标记或归类后自动切下一张">
        自动下一张：${settings.autoAdvance ? '开' : '关'}
      </button>
    </div>
  `;
}

function renderFilmstrip(visible, current) {
  const strip = $('filmstrip');
  if (viewMode === 'gallery' || !settings.showFilmstrip || !visible.length) {
    strip.classList.add('hidden');
    return;
  }
  strip.classList.remove('hidden');
  strip.innerHTML = visible.map((s) => {
    const cat = getCategory(s.catId);
    const st = getEffectiveStars(s, 'all');
    const isPin = viewMode === 'compare' && s.id === pinnedId;
    return `
      <div class="f-item ${s.id === current?.id ? 'selected' : ''} ${isPin ? 'pinned' : ''} ${s.flag === 'reject' ? 'is-reject' : ''}" data-film-id="${s.id}">
        <img src="${s.dataUrl}" alt="${esc(s.name)}" draggable="false">
        ${st ? `<span class="f-badge">${st}★</span>` : ''}
        ${cat ? `<div class="f-bar" style="background:${cat.color}"></div>` : ''}
      </div>
    `;
  }).join('');
}

function renderInspector(current) {
  // Hide redundant mini preview card in Loupe/Compare mode
  $('previewSec').classList.toggle('hidden', viewMode !== 'gallery');
  if (!current) return;

  $('previewFrame').innerHTML = `<img src="${current.dataUrl}" alt="${esc(current.name)}">`;
  $('previewFoot').textContent = `${current.dir}/${current.name} · ${current.dims}`;

  $('histSourceTag').textContent = current.decode;
  $('histBox').innerHTML = buildHistogramSvg(current.id);
  $('exifStrip').innerHTML = `
    <span>${esc(current.exif.focal)}</span>
    <span>${esc(current.exif.ap)}</span>
    <span>${esc(current.exif.sh)}</span>
    <span>${esc(current.exif.iso)}</span>
  `;

  const fmtStar = (v) => (v == null ? '—（未记录）' : v === 0 ? '0 星（已清除）' : '★'.repeat(v));
  $('starSourceList').innerHTML = `
    <div class="kv"><span class="kv-k">机内主文件 EXIF</span><span class="kv-v star">${fmtStar(current.sources.cameraExif)}</span></div>
    <div class="kv"><span class="kv-k">RAW 内嵌 XMP</span><span class="kv-v star">${fmtStar(current.sources.rawXmp)}</span></div>
    <div class="kv"><span class="kv-k">配对 JPG EXIF</span><span class="kv-v star">${fmtStar(current.sources.jpgExif)}</span></div>
    <div class="kv"><span class="kv-k">同名 XMP 旁车</span><span class="kv-v star">${fmtStar(current.sources.sidecarXmp)}</span></div>
    <div class="kv"><span class="kv-k">PhotoCull 本地评级</span><span class="kv-v star">${fmtStar(current.localStars)}</span></div>
  `;

  const conf = hasStarConflict(current);
  const banner = $('conflictBanner');
  if (conf && settings.showConflictHint) {
    banner.classList.remove('hidden');
    banner.textContent = '评分来源冲突：机内原星与 XMP 旁车不一致，软件已分别保留原始值，不会静默改写原片。';
  } else {
    banner.classList.add('hidden');
  }

  $('decodeTag').textContent = current.decode;
  $('fileIdentityList').innerHTML = `
    <div class="kv"><span class="kv-k">相对目录</span><span class="kv-v">${esc(current.dir)}</span></div>
    <div class="kv"><span class="kv-k">配对状态</span><span class="kv-v ${current.ambiguous ? 'warn' : ''}">${esc(current.pairType)}</span></div>
    <div class="kv"><span class="kv-k">成员文件</span><span class="kv-v">${current.members.map(esc).join('<br>')}</span></div>
    <div class="kv"><span class="kv-k">机身镜头</span><span class="kv-v">${esc(current.exif.camera)}<br>${esc(current.exif.lens)}</span></div>
    <div class="kv"><span class="kv-k">拍摄时间</span><span class="kv-v">${esc(current.exif.time)}</span></div>
  `;
}

function buildHistogramSvg(seedStr) {
  let h = 0;
  for (const ch of seedStr) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const pts = (shift, scale) => {
    const out = ['0,80'];
    for (let i = 0; i <= 24; i++) {
      const x = (i / 24) * 240;
      const v = Math.sin((i + shift + (h % 7)) * 0.42) * 0.45 + Math.cos((i * 0.23) + shift) * 0.35 + 0.52;
      const y = clamp(78 - v * scale, 6, 78);
      out.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    out.push('240,80');
    return out.join(' ');
  };
  return `<svg viewBox="0 0 240 80" preserveAspectRatio="none">
    <polygon points="${pts(0, 56)}" fill="rgba(235,96,96,0.42)"/>
    <polygon points="${pts(2, 62)}" fill="rgba(78,201,120,0.42)"/>
    <polygon points="${pts(4, 58)}" fill="rgba(88,156,255,0.42)"/>
  </svg>`;
}

function renderStatusBar(visible, current) {
  if (viewMode === 'gallery') {
    $('statusLeft').innerHTML = `
      <span>网格密度</span>
      <input type="range" id="densitySlider" min="150" max="340" value="${settings.cardWidth}" style="width:92px;accent-color:var(--c-accent);">
      <span class="mini-tag">双击照片切换大图 · 右键对比</span>
    `;
  } else {
    $('statusLeft').innerHTML = `
      <button type="button" class="btn xs ${settings.showFilmstrip ? 'active' : ''}" data-cmd="toggleFilm">胶片条</button>
      <button type="button" class="btn xs ${settings.showHud ? 'active' : ''}" data-cmd="toggleHud">参数浮层</button>
      <button type="button" class="btn xs" data-cmd="toggleDecodeSim">模拟切换解码质量</button>
      ${viewMode === 'loupe' ? '<span class="mini-tag">双击照片返回画廊</span>' : ''}
    `;
  }
  const idx = current ? visible.findIndex((s) => s.id === current.id) + 1 : 0;
  $('statusStats').textContent = `${idx} / ${visible.length} 张 · 入选 ${shots.filter(isExportable).length} 组`;
}

/* ==================== PAN & ZOOM INTERACTION ==================== */
function wirePanZoom(pane) {
  if (!pane) return;
  let dragging = false;
  let sx = 0;
  let sy = 0;
  let bx = 0;
  let by = 0;

  pane.onmousedown = (e) => {
    if (e.button !== 0 || e.target.closest('button') || e.target.closest('.ai-box')) return;
    dragging = true;
    sx = e.clientX;
    sy = e.clientY;
    bx = panX;
    by = panY;
    pane.classList.add('dragging');
  };

  window.onmousemove = (e) => {
    if (!dragging) return;
    panX = bx + (e.clientX - sx);
    panY = by + (e.clientY - sy);
    applyViewportTransform();
  };

  window.onmouseup = () => {
    dragging = false;
    pane.classList.remove('dragging');
  };

  pane.onwheel = (e) => {
    e.preventDefault();
    if (settings.wheelAction === 'nav') {
      stepPhoto(e.deltaY > 0 ? 1 : -1);
      return;
    }
    const next = clamp(zoom + (e.deltaY < 0 ? 0.25 : -0.25), 0.5, 8);
    zoom = Math.round(next * 100) / 100;
    if (zoom <= 1) { panX = 0; panY = 0; }
    applyViewportTransform();
    const slider = $('zoomRange');
    if (slider) slider.value = String(Math.round(zoom * 100));
    const val = document.querySelector('.zoom-val');
    if (val) val.textContent = Math.round(zoom * 100) + '%';
  };
}

function applyViewportTransform() {
  all('.viewport-inner').forEach((el, idx) => {
    if (viewMode === 'compare' && !settings.syncCompare && idx === 1) return;
    el.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`;
  });
}

/* ==================== MODALS & SETTINGS CENTER ==================== */
function openModal(html) {
  $('modalBox').innerHTML = html;
  $('modalBg').classList.add('open');
}

function closeModal() {
  $('modalBg').classList.remove('open');
}

function openDemoFolderModal() {
  openModal(`
    <h3>选择模拟拍摄目录（UI 空壳演示数据）</h3>
    <p class="sub">当前为 UI 空壳原型，使用内置虚构照片记录验证交互与按键布局，不会访问或修改你的本地磁盘文件。</p>
    <div style="display:flex;flex-direction:column;gap:8px;">
      ${DEMO_FOLDERS.map((f, idx) => `
        <button type="button" class="choice-card ${idx === folderIndex ? 'active' : ''}" data-pick-folder="${idx}">
          <strong>${esc(f.name)}</strong>
          <span>${esc(f.desc)}</span>
        </button>
      `).join('')}
    </div>
    <div class="modal-actions">
      <button type="button" class="btn" data-close-modal>关闭</button>
    </div>
  `);
}

function openBatchCatModal() {
  const lines = cats.map((c) => c.name).join('\n');
  openModal(`
    <h3>批量编辑分类目录（每行一个分类，自动分配代表色）</h3>
    <p class="sub">每个分类自带代表色，统一应用于左栏、卡片色条、胶片条和悬浮分类栏。最多支持 10 个分类。</p>
    <textarea class="field-textarea" id="catBatchText">${esc(lines)}</textarea>
    <div class="modal-actions">
      <button type="button" class="btn" data-close-modal>取消</button>
      <button type="button" class="btn primary" id="btnSaveCats">保存目录</button>
    </div>
  `);
  $('btnSaveCats').onclick = () => {
    const names = $('catBatchText').value
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 10);
    if (!names.length) {
      toast('请至少保留 1 个分类');
      return;
    }
    cats = names.map((name, i) => ({
      id: cats[i]?.id || ('c' + (i + 1) + '_' + Date.now()),
      name,
      color: cats[i]?.color || CAT_COLORS[i % CAT_COLORS.length]
    }));
    closeModal();
    renderAll();
    toast(`已更新 ${cats.length} 个分类目录`);
  };
}

let exportOpt = { mode: 'copy', pair: 'both', xmp: true, confirmMove: false, target: 'D:\\Exports\\2027-活动精选（模拟路径）' };

function openExportModal() {
  const list = shots.filter(isExportable);
  const totalFiles = list.reduce((sum, s) => {
    const n = exportOpt.pair === 'both' ? s.members.length : 1;
    return sum + n;
  }, 0);

  openModal(`
    <h3>导出确认（安全防误操作壳子）</h3>
    <p class="sub">默认仅执行<strong>复制</strong>，原片与原目录保持只读不动。切换到「移动原片」时需二次确认。</p>

    <div class="choice-grid">
      <button type="button" class="choice-card ${exportOpt.mode === 'copy' ? 'active' : ''}" data-exp-mode="copy">
        <strong>复制入选原片（默认安全）</strong>
        <span>保留存储卡/源目录全部原片，重名时整组跳过不覆盖。</span>
      </button>
      <button type="button" class="choice-card warn ${exportOpt.mode === 'move' ? 'active' : ''}" data-exp-mode="move">
        <strong>移动入选原片（高风险）</strong>
        <span>会从原目录移走选中文件（含已有 XMP），需下方二次确认。</span>
      </button>
    </div>

    <div class="summary-box">
      <div class="kv"><span class="kv-k">预计导出照片组</span><span class="kv-v">${list.length} 组</span></div>
      <div class="kv"><span class="kv-k">预计涉及文件数</span><span class="kv-v">${totalFiles} 个原始文件</span></div>
      <div class="kv"><span class="kv-k">配对文件策略</span>
        <span class="kv-v">
          <button type="button" class="btn xs ${exportOpt.pair === 'both' ? 'active' : ''}" data-exp-pair="both">RAW+JPG</button>
          <button type="button" class="btn xs ${exportOpt.pair === 'raw' ? 'active' : ''}" data-exp-pair="raw">仅 RAW</button>
          <button type="button" class="btn xs ${exportOpt.pair === 'jpg' ? 'active' : ''}" data-exp-pair="jpg">仅 JPG</button>
        </span>
      </div>
      <div class="kv"><span class="kv-k">导出 XMP 侧车星级（保留原有修图字段）</span>
        <button type="button" class="switch ${exportOpt.xmp ? 'on' : ''}" id="btnExpXmp"></button>
      </div>
    </div>

    <div>
      <div style="font-size:11.5px;color:var(--text-2);margin-bottom:5px;">目标目录（模拟占位）</div>
      <input type="text" class="field-input" id="expTargetInput" value="${esc(exportOpt.target)}">
    </div>

    ${exportOpt.mode === 'move' ? `
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--c-reject);cursor:pointer;">
        <input type="checkbox" id="chkMoveConfirm" ${exportOpt.confirmMove ? 'checked' : ''}>
        <span>我已确认将移动源目录中的 ${list.length} 组文件，并理解此操作会改变源目录内容</span>
      </label>
    ` : ''}

    <div class="modal-actions">
      <button type="button" class="btn" data-close-modal>取消</button>
      <button type="button" class="btn ${exportOpt.mode === 'move' ? 'danger' : 'primary'}" id="btnRunSimExport"
        ${list.length === 0 || (exportOpt.mode === 'move' && !exportOpt.confirmMove) ? 'disabled' : ''}>
        模拟执行${exportOpt.mode === 'move' ? '移动' : '复制'}（不写磁盘）
      </button>
    </div>
  `);

  all('[data-exp-mode]').forEach((b) => (b.onclick = () => {
    exportOpt.mode = b.dataset.expMode;
    exportOpt.confirmMove = false;
    openExportModal();
  }));
  all('[data-exp-pair]').forEach((b) => (b.onclick = () => {
    exportOpt.pair = b.dataset.expPair;
    openExportModal();
  }));
  $('btnExpXmp').onclick = () => { exportOpt.xmp = !exportOpt.xmp; openExportModal(); };
  $('expTargetInput').oninput = (e) => { exportOpt.target = e.target.value; };
  const chk = $('chkMoveConfirm');
  if (chk) chk.onchange = () => { exportOpt.confirmMove = chk.checked; openExportModal(); };
  $('btnRunSimExport').onclick = () => {
    const amb = list.filter((s) => s.ambiguous).length;
    openModal(`
      <h3>模拟导出演练结果</h3>
      <p class="sub">UI 空壳演练完成，<strong>未对磁盘执行任何写入或移动</strong>。</p>
      <div class="summary-box">
        <div class="kv"><span class="kv-k">操作方式</span><span class="kv-v">${exportOpt.mode === 'move' ? '移动原片' : '复制原片（只读保护）'}</span></div>
        <div class="kv"><span class="kv-k">演练成功</span><span class="kv-v" style="color:var(--c-pick)">${list.length - amb} 组</span></div>
        <div class="kv"><span class="kv-k">自动跳过（同名多 RAW 歧义）</span><span class="kv-v warn">${amb} 组</span></div>
        <div class="kv"><span class="kv-k">XMP 侧车写入</span><span class="kv-v">${exportOpt.xmp ? '开启（保留原修图节点）' : '关闭'}</span></div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn primary" data-close-modal>完成</button>
      </div>
    `);
  };
}

const SETTINGS_TABS = [
  { id: 'general', name: '通用与外观' },
  { id: 'viewer', name: '浏览与缩放' },
  { id: 'keys', name: '快捷键方案' },
  { id: 'ai', name: '原片与本地 AI' }
];

function openSettings() {
  $('settingsBg').classList.add('open');
  renderSettings();
}

function closeSettings() {
  $('settingsBg').classList.remove('open');
}

function renderSettings() {
  const q = $('setSearch').value.trim().toLowerCase();
  $('setTabs').innerHTML = SETTINGS_TABS.map((t) => `
    <button type="button" class="nav-row ${settingsTab === t.id ? 'active' : ''}" data-settab="${t.id}">
      <span>${t.name}</span>
    </button>
  `).join('');

  const activeTab = SETTINGS_TABS.find((t) => t.id === settingsTab) || SETTINGS_TABS[0];
  $('setHeadTitle').textContent = q ? `搜索：“${q}”` : activeTab.name;

  const rows = [
    {
      tab: 'general', title: '界面主题', desc: '深色中性暗房避免色偏干扰，日间浅色适合亮光环境',
      control: `<div class="seg"><button type="button" class="seg-btn ${settings.theme === 'dark' ? 'active' : ''}" data-set="theme:dark">深色暗房</button><button type="button" class="seg-btn ${settings.theme === 'light' ? 'active' : ''}" data-set="theme:light">日间浅色</button></div>`
    },
    {
      tab: 'general', title: '选片逻辑模式', desc: '完整四态适合严格筛片；仅选入选模式无需逐张标记淘汰',
      control: `<div class="seg"><button type="button" class="seg-btn ${settings.cullMode === 'four' ? 'active' : ''}" data-set="cullMode:four">完整四态</button><button type="button" class="seg-btn ${settings.cullMode === 'pick' ? 'active' : ''}" data-set="cullMode:pick">仅选入选</button></div>`
    },
    {
      tab: 'general', title: '标记 / 归类后自动下一张', desc: '单手连续键盘选片时自动推进焦点',
      control: `<button type="button" class="switch ${settings.autoAdvance ? 'on' : ''}" data-toggle="autoAdvance"></button>`
    },
    {
      tab: 'viewer', title: '鼠标滚轮行为', desc: '大图/对比模式下滚轮用于缩放还是前后翻页',
      control: `<div class="seg"><button type="button" class="seg-btn ${settings.wheelAction === 'zoom' ? 'active' : ''}" data-set="wheelAction:zoom">缩放画面</button><button type="button" class="seg-btn ${settings.wheelAction === 'nav' ? 'active' : ''}" data-set="wheelAction:nav">切换照片</button></div>`
    },
    {
      tab: 'viewer', title: '对比默认同步缩放与平移', desc: '放大检查一张照片的合焦时，另一张同步对齐同区域',
      control: `<button type="button" class="switch ${settings.syncCompare ? 'on' : ''}" data-toggle="syncCompare"></button>`
    },
    {
      tab: 'viewer', title: '大图显示参数浮层 (HUD)', desc: '左上角紧凑显示文件配对、解码来源与拍摄参数',
      control: `<button type="button" class="switch ${settings.showHud ? 'on' : ''}" data-toggle="showHud"></button>`
    },
    {
      tab: 'viewer', title: '大图与对比底部胶片条', desc: '快速跳转并查看分类代表色条',
      control: `<button type="button" class="switch ${settings.showFilmstrip ? 'on' : ''}" data-toggle="showFilmstrip"></button>`
    },
    {
      tab: 'keys', title: '分类目录快捷方案（4 套防冲突）', desc: '一键切换第 1–10 个分类的触发键，避免与普通星级冲突',
      control: `<div class="seg">
        <button type="button" class="seg-btn ${settings.catShortcutScheme === 'direct' ? 'active' : ''}" data-set="catShortcutScheme:direct">1–0</button>
        <button type="button" class="seg-btn ${settings.catShortcutScheme === 'alt' ? 'active' : ''}" data-set="catShortcutScheme:alt">Alt+1–0</button>
        <button type="button" class="seg-btn ${settings.catShortcutScheme === 'ctrl' ? 'active' : ''}" data-set="catShortcutScheme:ctrl">Ctrl+1–0</button>
        <button type="button" class="seg-btn ${settings.catShortcutScheme === 'fn' ? 'active' : ''}" data-set="catShortcutScheme:fn">F1–F10</button>
      </div>`
    },
    {
      tab: 'keys', title: '视图与浏览操作示例', desc: '最终版支持全部操作自定义键位',
      control: `<span class="kbd">← / →</span> <span class="kbd">Enter</span> <span class="kbd">C</span> <span class="kbd">F</span> <span class="kbd">Space</span>`
    },
    {
      tab: 'keys', title: '筛选与撤销操作示例', desc: '保留 / 待定 / 淘汰 / 撤销',
      control: `<span class="kbd">P</span> <span class="kbd">U</span> <span class="kbd">X</span> <span class="kbd">Ctrl+Z</span>`
    },
    {
      tab: 'ai', title: 'RAW 预览优先策略', desc: '优先秒开内嵌预览，放大检查细节时按需完整解码',
      control: `<div class="seg"><button type="button" class="seg-btn ${settings.rawStrategy === 'embedded' ? 'active' : ''}" data-set="rawStrategy:embedded">内嵌优先</button><button type="button" class="seg-btn ${settings.rawStrategy === 'auto-full' ? 'active' : ''}" data-set="rawStrategy:auto-full">放大自动解码</button></div>`
    },
    {
      tab: 'ai', title: '多来源评分冲突高亮提示', desc: '当机内 EXIF 星级与同名 XMP 不一致时弹出不改原片提示',
      control: `<button type="button" class="switch ${settings.showConflictHint ? 'on' : ''}" data-toggle="showConflictHint"></button>`
    },
    {
      tab: 'ai', title: '本地 AI 推理硬件偏好（模拟项）', desc: '基础选片完全不依赖独显或 NPU',
      control: `<div class="seg">
        <button type="button" class="seg-btn ${settings.aiDevice === 'auto' ? 'active' : ''}" data-set="aiDevice:auto">自动</button>
        <button type="button" class="seg-btn ${settings.aiDevice === 'npu' ? 'active' : ''}" data-set="aiDevice:npu">NPU</button>
        <button type="button" class="seg-btn ${settings.aiDevice === 'gpu' ? 'active' : ''}" data-set="aiDevice:gpu">GPU</button>
        <button type="button" class="seg-btn ${settings.aiDevice === 'cpu' ? 'active' : ''}" data-set="aiDevice:cpu">CPU</button>
      </div>`
    }
  ];

  const shown = rows.filter((r) => q ? (r.title + r.desc).toLowerCase().includes(q) : r.tab === settingsTab);
  $('setBody').innerHTML = shown.map((r) => `
    <div class="set-row">
      <div class="set-row-l">
        <strong>${r.title}</strong>
        <span>${r.desc}</span>
      </div>
      <div>${r.control}</div>
    </div>
  `).join('') || '<p class="ai-off-hint">没有匹配的设置项</p>';
}

function resetFilters() {
  filterFlag = 'all';
  filterCat = '';
  filterOrigin = 'all';
  filterMinStars = 0;
  filterGroup = '';
  renderAll();
  toast('已清除全部筛选条件');
}

/* ==================== CONTEXT MENU ==================== */
function openContextMenu(x, y, shot) {
  currentId = shot.id;
  renderAll();
  const menu = $('ctxMenu');
  menu.innerHTML = `
    <button type="button" class="btn" data-ctx="compare">以此图为主图并排对比</button>
    <div class="ctx-sep"></div>
    <button type="button" class="btn" data-ctx="pick">标记为保留</button>
    <button type="button" class="btn" data-ctx="maybe">标记为待定</button>
    <button type="button" class="btn" data-ctx="reject">标记为淘汰（不删原片）</button>
    <div class="ctx-sep"></div>
    ${cats.map((c) => `
      <button type="button" class="btn" data-ctx-cat="${c.id}">
        <i class="dot" style="background:${c.color}"></i>
        <span>归入：${esc(c.name)}</span>
      </button>
    `).join('')}
  `;
  menu.style.left = Math.min(x, window.innerWidth - 210) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - 280) + 'px';
  menu.classList.add('open');
}

function closeContextMenu() {
  $('ctxMenu').classList.remove('open');
}

/* ==================== GLOBAL EVENT DELEGATION ==================== */
document.addEventListener('click', (e) => {
  const ctxBtn = e.target.closest('[data-ctx]');
  if (ctxBtn) {
    const act = ctxBtn.dataset.ctx;
    closeContextMenu();
    if (act === 'loupe') setView('loupe');
    else if (act === 'compare') setView('compare');
    else setFlag(act);
    return;
  }
  const ctxCat = e.target.closest('[data-ctx-cat]');
  if (ctxCat) {
    toggleCategory(ctxCat.dataset.ctxCat);
    closeContextMenu();
    return;
  }
  if (!e.target.closest('#ctxMenu')) closeContextMenu();

  if (e.target.closest('[data-close-modal]') || e.target === $('modalBg')) {
    closeModal();
    return;
  }
  if (e.target === $('settingsBg')) {
    closeSettings();
    return;
  }

  const folderBtn = e.target.closest('[data-pick-folder]');
  if (folderBtn) {
    loadDemoFolder(Number(folderBtn.dataset.pickFolder));
    closeModal();
    return;
  }

  const viewBtn = e.target.closest('[data-view]');
  if (viewBtn) {
    setView(viewBtn.dataset.view);
    return;
  }

  const filterFlagBtn = e.target.closest('[data-filter-flag]');
  if (filterFlagBtn) {
    filterFlag = filterFlagBtn.dataset.filterFlag;
    renderAll();
    return;
  }

  const cullModeBtn = e.target.closest('[data-cullmode]');
  if (cullModeBtn) {
    settings.cullMode = cullModeBtn.dataset.cullmode;
    if (settings.cullMode === 'pick' && (filterFlag === 'maybe' || filterFlag === 'reject')) filterFlag = 'all';
    renderAll();
    toast(settings.cullMode === 'pick' ? '已切换为「仅选入选（免淘汰）」模式' : '已切换为「完整四态」模式');
    return;
  }

  const filterCatBtn = e.target.closest('[data-filter-cat]');
  if (filterCatBtn) {
    const cid = filterCatBtn.dataset.filterCat;
    filterCat = filterCat === cid ? '' : cid;
    renderAll();
    return;
  }

  const assignCatBtn = e.target.closest('[data-assign-cat]');
  if (assignCatBtn) {
    toggleCategory(assignCatBtn.dataset.assignCat);
    return;
  }

  const originBtn = e.target.closest('[data-origin]');
  if (originBtn) {
    filterOrigin = originBtn.dataset.origin;
    renderAll();
    return;
  }

  const minStarBtn = e.target.closest('[data-minstar]');
  if (minStarBtn) {
    filterMinStars = Number(minStarBtn.dataset.minstar);
    renderAll();
    return;
  }

  const groupBtn = e.target.closest('[data-group]');
  if (groupBtn) {
    filterGroup = groupBtn.dataset.group;
    renderAll();
    return;
  }

  const flagBtn = e.target.closest('[data-flag]');
  if (flagBtn) {
    setFlag(flagBtn.dataset.flag);
    return;
  }

  const starBtn = e.target.closest('[data-star]');
  if (starBtn) {
    setLocalStars(Number(starBtn.dataset.star));
    return;
  }

  const zoomStep = e.target.closest('[data-zoom-step]');
  if (zoomStep) {
    zoom = clamp(Math.round((zoom + Number(zoomStep.dataset.zoomStep)) * 100) / 100, 0.5, 8);
    if (zoom <= 1) { panX = 0; panY = 0; }
    renderAll();
    return;
  }

  const zoomSet = e.target.closest('[data-zoom-set]');
  if (zoomSet) {
    zoom = Number(zoomSet.dataset.zoomSet);
    panX = 0;
    panY = 0;
    renderAll();
    return;
  }

  const faceBox = e.target.closest('.ai-box');
  if (faceBox) {
    zoom = 2.6;
    panX = 0;
    panY = 45;
    renderAll();
    flashFeedback('已放大复核该人脸区域 (260%)', 'var(--c-ai)');
    return;
  }

  const quickPick = e.target.closest('[data-quick-pick]');
  if (quickPick) {
    currentId = quickPick.dataset.quickPick;
    setFlag('pick');
    return;
  }
  const quickCompare = e.target.closest('[data-quick-compare]');
  if (quickCompare) {
    currentId = quickCompare.dataset.quickCompare;
    setView('compare');
    return;
  }

  const card = e.target.closest('.card[data-shot-id]');
  if (card) {
    currentId = card.dataset.shotId;
    all('.card[data-shot-id]').forEach((el) => el.classList.toggle('selected', el.dataset.shotId === currentId));
    const visible = getVisibleShots();
    const current = getCurrentShot(visible);
    renderSidebar(current);
    renderCullBar(current);
    renderInspector(current);
    renderStatusBar(visible, current);
    return;
  }

  const film = e.target.closest('.f-item[data-film-id]');
  if (film) {
    currentId = film.dataset.filmId;
    resetViewport();
    renderAll();
    return;
  }

  const setTabBtn = e.target.closest('[data-settab]');
  if (setTabBtn) {
    settingsTab = setTabBtn.dataset.settab;
    renderSettings();
    return;
  }

  const setBtn = e.target.closest('[data-set]');
  if (setBtn) {
    const [k, v] = setBtn.dataset.set.split(':');
    settings[k] = v;
    renderSettings();
    renderAll();
    return;
  }

  const toggleBtn = e.target.closest('[data-toggle]');
  if (toggleBtn) {
    const k = toggleBtn.dataset.toggle;
    settings[k] = !settings[k];
    if ($('settingsBg').classList.contains('open')) renderSettings();
    renderAll();
    return;
  }

  const cmdBtn = e.target.closest('[data-cmd]');
  if (cmdBtn) {
    const cmd = cmdBtn.dataset.cmd;
    if (cmd === 'prev') stepPhoto(-1);
    else if (cmd === 'next') stepPhoto(1);
    else if (cmd === 'toggleAi') { aiEnabled = !aiEnabled; renderAll(); toast(aiEnabled ? '已开启本地 AI 演示浮层' : '已关闭本地 AI'); }
    else if (cmd === 'toggleSync') { settings.syncCompare = !settings.syncCompare; renderAll(); }
    else if (cmd === 'swapCompare') { const tmp = pinnedId; pinnedId = currentId; currentId = tmp; renderAll(); }
    else if (cmd === 'promoteCandidate') { pinnedId = currentId; stepPhoto(1); flashFeedback('已将候选设为锁定主图', 'var(--c-accent)'); }
    else if (cmd === 'toggleRail') { settings.railExpanded = !settings.railExpanded; renderAll(); }
    else if (cmd === 'toggleAdvance') { settings.autoAdvance = !settings.autoAdvance; renderAll(); }
    else if (cmd === 'toggleFilm') { settings.showFilmstrip = !settings.showFilmstrip; renderAll(); }
    else if (cmd === 'toggleHud') { settings.showHud = !settings.showHud; renderAll(); }
    else if (cmd === 'toggleDecodeSim') {
      const s = shots.find((x) => x.id === currentId);
      if (s) {
        const order = [['preview', '内嵌预览'], ['low', '低清预览提示'], ['full', '完整解码']];
        const i = (order.findIndex((o) => o[0] === s.decodeLevel) + 1) % order.length;
        s.decodeLevel = order[i][0];
        s.decode = order[i][1];
        flashFeedback('模拟状态切换：' + s.decode);
        renderAll();
      }
    }
    return;
  }

  if (e.target.closest('#btnQuickCat')) {
    if (viewMode === 'loupe') {
      settings.railExpanded = true;
      renderAll();
    } else {
      openBatchCatModal();
    }
  }
});

document.addEventListener('dblclick', (e) => {
  if (e.target.closest('button') || e.target.closest('.ai-box')) return;

  const card = e.target.closest('.card[data-shot-id]');
  if (card) {
    currentId = card.dataset.shotId;
    setView('loupe');
    return;
  }
  if (e.target.closest('#previewFrame')) {
    setView('loupe');
    return;
  }
  if (viewMode === 'loupe' && e.target.closest('#loupePane')) {
    if (immersive) toggleImmersive(false);
    setView('gallery');
  }
});

document.addEventListener('contextmenu', (e) => {
  const card = e.target.closest('.card[data-shot-id]');
  if (card) {
    e.preventDefault();
    const s = shots.find((x) => x.id === card.dataset.shotId);
    if (s) openContextMenu(e.clientX, e.clientY, s);
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'densitySlider') {
    settings.cardWidth = Number(e.target.value);
    const grid = document.querySelector('.gallery-grid');
    if (grid) grid.style.setProperty('--card-w', settings.cardWidth + 'px');
  } else if (e.target.id === 'zoomRange') {
    zoom = Number(e.target.value) / 100;
    if (zoom <= 1) { panX = 0; panY = 0; }
    applyViewportTransform();
    const val = document.querySelector('.zoom-val');
    if (val) val.textContent = e.target.value + '%';
  } else if (e.target.id === 'setSearch') {
    renderSettings();
  }
});

/* Static Header / Footer Button Wiring */
$('btnHome').onclick = () => setView('gallery');
$('btnDemoFolder').onclick = openDemoFolderModal;
$('btnToggleLeft').onclick = () => { leftOpen = !leftOpen; renderAll(); };
$('btnToggleRight').onclick = () => { rightOpen = !rightOpen; renderAll(); };
$('btnAiMaster').onclick = () => { aiEnabled = !aiEnabled; renderAll(); toast(aiEnabled ? '本地 AI 辅助已开启' : '本地 AI 辅助已关闭'); };
$('btnUndo').onclick = doUndo;
$('btnTheme').onclick = () => { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; renderAll(); };
$('btnSettings').onclick = openSettings;
$('btnCloseSettings').onclick = closeSettings;
$('btnResetSettings').onclick = () => { settings = { ...DEFAULT_SETTINGS }; renderSettings(); renderAll(); toast('已恢复默认设置'); };
$('btnExport').onclick = openExportModal;
$('btnResetFilters').onclick = resetFilters;
$('btnEditCats').onclick = openBatchCatModal;
$('btnImmersive').onclick = () => toggleImmersive(true);
$('btnExitImm').onclick = () => toggleImmersive(false);

/* Keyboard Interaction */
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea')) {
    if (e.key === 'Escape') { closeModal(); closeSettings(); }
    return;
  }
  if (e.key === 'Escape') {
    if ($('modalBg').classList.contains('open')) { closeModal(); return; }
    if ($('settingsBg').classList.contains('open')) { closeSettings(); return; }
    if (immersive) { toggleImmersive(false); return; }
    if (viewMode !== 'gallery') { setView('gallery'); return; }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    doUndo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key === ',') {
    e.preventDefault();
    openSettings();
    return;
  }

  // 4-scheme category shortcuts
  if (settings.catShortcutScheme === 'fn' && /^F([1-9]|10)$/.test(e.key)) {
    const idx = Number(e.key.slice(1)) - 1;
    if (cats[idx]) { e.preventDefault(); toggleCategory(cats[idx].id); return; }
  }
  if (/^[0-9]$/.test(e.key)) {
    const idx = e.key === '0' ? 9 : Number(e.key) - 1;
    const scheme = settings.catShortcutScheme;
    const match =
      (scheme === 'direct' && !e.altKey && !e.ctrlKey && !e.metaKey) ||
      (scheme === 'alt' && e.altKey && !e.ctrlKey) ||
      (scheme === 'ctrl' && e.ctrlKey && !e.altKey);
    if (match && cats[idx]) {
      e.preventDefault();
      toggleCategory(cats[idx].id);
      return;
    }
  }

  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') { e.preventDefault(); stepPhoto(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); stepPhoto(1); }
  else if (e.key === 'Enter' && viewMode === 'gallery') { e.preventDefault(); setView('loupe'); }
  else if (k === 'g') setView('gallery');
  else if (k === 'c') setView('compare');
  else if (k === 'f') toggleImmersive();
  else if (k === 'p') setFlag('pick');
  else if (k === 'u' && settings.cullMode === 'four') setFlag('maybe');
  else if (k === 'x' && settings.cullMode === 'four') setFlag('reject');
  else if (k === 't') { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; renderAll(); }
  else if (e.key === ' ' && viewMode !== 'gallery') {
    e.preventDefault();
    zoom = zoom === 1 ? 2.5 : 1;
    panX = 0; panY = 0;
    renderAll();
  }
});

/* Boot */
loadDemoFolder(0);
