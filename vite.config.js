import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// إصلاح html2canvas للنص العربي: لا تُرسم الكلمة العربية حرفاً حرفاً (كان ذلك يفكّك الحروف في PDF على Safari)
const H2C_PATCHES = [
  [
    "return styles.letterSpacing !== 0 ? segmentGraphemes(value) : segmentWords(value, styles);",
    "return styles.letterSpacing !== 0 && !AR_RE.test(value) ? segmentGraphemes(value) : segmentWords(value, styles);"
  ],
  [
    "if (clientRects.length > 1) {",
    "if (clientRects.length > 1 && AR_RE.test(text)) { textBounds.push(new TextBounds(text, unionRects(context, clientRects))); } else if (clientRects.length > 1) {"
  ],
  [
    "var TextBounds = /** @class */ (function () {",
    "/* Shutter patch: Arabic words are never drawn letter by letter (that breaks the joining of letters) */\nvar AR_RE = /[\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF]/;\nvar unionRects = function (context, list) {\n    var rs = Array.from(list).filter(function (r) { return r.width !== 0; });\n    if (!rs.length) return Bounds.EMPTY;\n    var l = Math.min.apply(null, rs.map(function (r) { return r.left; })), t = Math.min.apply(null, rs.map(function (r) { return r.top; }));\n    var R = Math.max.apply(null, rs.map(function (r) { return r.right; })), B = Math.max.apply(null, rs.map(function (r) { return r.bottom; }));\n    return new Bounds(l + context.windowBounds.left, t + context.windowBounds.top, R - l, B - t);\n};\nvar TextBounds = /** @class */ (function () {"
  ],
  [
    "if (letterSpacing === 0) {",
    "if (letterSpacing === 0 || AR_RE.test(text.text)) {"
  ]
];
const html2canvasArabic = {
  name: 'html2canvas-arabic',
  transform(code, id) {
    if (!/html2canvas[\\/]dist[\\/]/.test(id)) return null;
    let out = code;
    for (const [a, b] of H2C_PATCHES) {
      if (out.split(a).length !== 2) throw new Error('html2canvas-arabic: لم يُعثر على موضع التعديل: ' + a);
      out = out.replace(a, () => b);
    }
    return { code: out, map: null };
  },
};

export default defineConfig({
  plugins: [react(), html2canvasArabic],
  optimizeDeps: { exclude: ['html2canvas'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
