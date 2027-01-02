#nullable enable
using System;
using System.Buffers;

namespace PhotoCull;

internal static class LocalMetrics
{
    public static (int detail, int noise) Measure(byte[] rgb, int w, int h)
    {
        if (rgb is null || w < 2 || h < 2 || (long)w * h * 3 > rgb.Length) return (0, 0);
        int pixels = w * h, bw = w >> 1, bh = h >> 1, blocks = bw * bh;
        var pool = ArrayPool<float>.Shared;
        float[]? lum = null, sm = null, tex = null, hh = null;
        try
        {
            lum = pool.Rent(pixels);
            sm = pool.Rent(pixels);
            tex = pool.Rent(blocks);
            hh = pool.Rent(blocks);
            for (int i = 0, p = 0; i < pixels; i++, p += 3)
                lum[i] = 0.299f * rgb[p] + 0.587f * rgb[p + 1] + 0.114f * rgb[p + 2];

            for (int by = 0, k = 0; by < bh; by++)
            {
                int r0 = (by << 1) * w, r1 = r0 + w;
                for (int bx = 0; bx < bw; bx++, k++)
                {
                    int x0 = bx << 1;
                    float a = lum[r0 + x0], b = lum[r0 + x0 + 1];
                    float c = lum[r1 + x0], d = lum[r1 + x0 + 1];
                    sm[k] = 0.25f * (a + b + c + d);
                    tex[k] = MathF.Abs(a + b - c - d) * 0.5f + MathF.Abs(a + c - b - d) * 0.5f;
                    hh[k] = MathF.Abs(a - b - c + d) * 0.5f;
                }
            }

            for (int by = 0, k = 0; by < bh; by++)
            {
                int u = (by > 0 ? by - 1 : 0) * bw, d = (by + 1 < bh ? by + 1 : bh - 1) * bw, row = by * bw;
                for (int bx = 0; bx < bw; bx++, k++)
                {
                    int l = bx > 0 ? bx - 1 : 0, r = bx + 1 < bw ? bx + 1 : bw - 1;
                    tex[k] += MathF.Abs(sm[row + r] - sm[row + l]) + MathF.Abs(sm[d + bx] - sm[u + bx]);
                }
            }

            Array.Sort(tex, hh, 0, blocks);
            int pick = Math.Max(1, blocks >> 2);
            Array.Sort(hh, 0, pick);
            float mad = (pick & 1) != 0 ? hh[pick >> 1] : 0.5f * (hh[(pick >> 1) - 1] + hh[pick >> 1]);
            float sigma = mad * (1f / 0.67448975f);
            int noise = Clamp100(100f * MathF.Exp(-sigma * (1f / 12f)));
            if (w < 3 || h < 3) return (0, noise);

            for (int r = 0; r < h; r++)
            {
                int r0 = (r > 0 ? r - 1 : 0) * w, r1 = r * w, r2 = (r + 1 < h ? r + 1 : h - 1) * w;
                for (int x = 0; x < w; x++)
                {
                    int x0 = x > 0 ? x - 1 : 0, x2 = x + 1 < w ? x + 1 : w - 1;
                    sm[r1 + x] = (lum[r0 + x0] + 2f * lum[r0 + x] + lum[r0 + x2]
                                + 2f * lum[r1 + x0] + 4f * lum[r1 + x] + 2f * lum[r1 + x2]
                                + lum[r2 + x0] + 2f * lum[r2 + x] + lum[r2 + x2]) * 0.0625f;
                }
            }

            float thr = MathF.Max(2f, 1.55f * sigma);
            double sum = 0;
            for (int r = 1; r < h - 1; r++)
            {
                int r0 = (r - 1) * w, r1 = r * w, r2 = (r + 1) * w;
                for (int x = 1; x < w - 1; x++)
                {
                    float gx = (sm[r0 + x + 1] + 2f * sm[r1 + x + 1] + sm[r2 + x + 1]
                              - sm[r0 + x - 1] - 2f * sm[r1 + x - 1] - sm[r2 + x - 1]) * 0.25f;
                    float gy = (sm[r2 + x - 1] + 2f * sm[r2 + x] + sm[r2 + x + 1]
                              - sm[r0 + x - 1] - 2f * sm[r0 + x] - sm[r0 + x + 1]) * 0.25f;
                    float ex = MathF.Sqrt(gx * gx + gy * gy) - thr;
                    if (ex > 0f) sum += ex * ex;
                }
            }

            float rms = MathF.Sqrt((float)(sum / ((w - 2) * (h - 2))));
            return (Clamp100(100f * rms / (rms + 9f)), noise);
        }
        finally
        {
            if (hh is not null) pool.Return(hh);
            if (tex is not null) pool.Return(tex);
            if (sm is not null) pool.Return(sm);
            if (lum is not null) pool.Return(lum);
        }
    }

    private static int Clamp100(float value) =>
        float.IsNaN(value) || value <= 0f ? 0 : value >= 100f ? 100 : (int)MathF.Round(value);
}
