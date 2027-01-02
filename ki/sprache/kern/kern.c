/* Rechenkern für das Sprachmodell (GPT-2, 12 Schichten, 768 breit): ein Wortstück nach dem anderen, mit gemerktem Verlauf.
 * Gewichte der Schichten mit 4 Bit, Wortliste mit 8 Bit. Bauen: siehe bauen.sh. */
#include <wasm_simd128.h>
#define N 768
#define KOEPFE 12
#define KOPF 64
#define SCHICHTEN 12
#define INNEN 3072
#define LANG 256
#define G 32
typedef unsigned char u8;
typedef signed char i8;

extern u8 __heap_base;
typedef struct { const u8 *w; const float *s; const float *b; int aus, ein; } Matrix; /* je Zeile ein/32 Gruppen */
typedef struct { const float *g, *b; } Norm;
typedef struct { Norm n1, n2; Matrix frag, misch, auf, ab; } Schicht;
static Schicht S[SCHICHTEN];
static Norm ende;
static const i8 *woerter, *orte;
static const float *wmass, *omass;
static int anzahl;
static float K[SCHICHTEN][LANG][N], V[SCHICHTEN][LANG][N];
static float x[N], h[N], q[3 * N], o[N], t[INNEN];
static i8 xq[INNEN] __attribute__((aligned(16)));
static float xs[INNEN / G];
static float achtung[SCHICHTEN * KOEPFE * LANG]; /* worauf jeder Kopf beim letzten Stück geachtet hat */
static float stand[SCHICHTEN + 1][N];           /* das letzte Stück vor der ersten und nach jeder Schicht */
static int an = (1 << SCHICHTEN) - 1;           /* je Schicht ein Bit, abgeschaltete werden übersprungen */
static float ergebnis[60000];

static inline float expf_(float v) {
  if (v < -87.f) return 0.f;
  if (v > 88.f) v = 88.f;
  float z = __builtin_floorf(v * 1.44269504f + .5f), r = v - z * .693359375f + z * 2.12194440e-4f;
  float p = 1.f + r * (1.f + r * (.5f + r * (.16666667f + r * (.041666667f + r * (.0083333333f + r * .0013888889f)))));
  union { int i; float f; } u = { ((int)z + 127) << 23 };
  return p * u.f;
}
static inline float gelu(float v) {
  float a = .79788456f * (v + .044715f * v * v * v);
  if (a > 9.f) return v;
  if (a < -9.f) return 0.f;
  return v / (1.f + expf_(-2.f * a));
}
static inline float summe(v128_t a) { return wasm_f32x4_extract_lane(a, 0) + wasm_f32x4_extract_lane(a, 1) + wasm_f32x4_extract_lane(a, 2) + wasm_f32x4_extract_lane(a, 3); }

static void norm(const Norm *n, const float *v, float *z) {
  float m = 0, s = 0;
  for (int i = 0; i < N; i++) m += v[i];
  m /= N;
  for (int i = 0; i < N; i++) s += (v[i] - m) * (v[i] - m);
  s = 1.f / __builtin_sqrtf(s / N + 1e-5f);
  for (int i = 0; i < N; i++) z[i] = (v[i] - m) * s * n->g[i] + n->b[i];
}
/* Eingang in Gruppen zu 32 auf ganze Zahlen von -127 bis 127 */
static void runden(const float *v, int n) {
  for (int g = 0; g < n / G; g++, v += G) {
    v128_t m = wasm_f32x4_splat(0);
    for (int i = 0; i < G; i += 4) m = wasm_f32x4_max(m, wasm_f32x4_abs(wasm_v128_load(v + i)));
    m = wasm_f32x4_max(m, wasm_i32x4_shuffle(m, m, 2, 3, 0, 1));
    float h = wasm_f32x4_extract_lane(m, 0), b = wasm_f32x4_extract_lane(m, 1);
    if (b > h) h = b;
    xs[g] = h / 127.f;
    v128_t f = wasm_f32x4_splat(h > 0 ? 127.f / h : 0.f);
#define R(k) wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(wasm_f32x4_mul(wasm_v128_load(v + k), f)))
    for (int i = 0; i < G; i += 16) wasm_v128_store(xq + g * G + i, wasm_i8x16_narrow_i16x8(wasm_i16x8_narrow_i32x4(R(i), R(i + 4)), wasm_i16x8_narrow_i32x4(R(i + 8), R(i + 12))));
  }
}
static void mal(const Matrix *m, const float *v, float *z) {
  int n = m->ein / G;
  runden(v, m->ein);
  const u8 *w = m->w;
  const float *s = m->s;
  const v128_t unten = wasm_i8x16_splat(15), acht = wasm_i8x16_splat(8);
  for (int r = 0; r < m->aus; r++) {
    v128_t a = wasm_f32x4_splat(0);
    for (int g = 0; g < n; g++, w += 16) {
      v128_t p = wasm_v128_load(w), e = wasm_v128_load(xq + g * G), f = wasm_v128_load(xq + g * G + 16);
      v128_t c = wasm_i8x16_sub(wasm_v128_and(p, unten), acht), d = wasm_i8x16_sub(wasm_u8x16_shr(p, 4), acht);
      v128_t i = wasm_i16x8_add(wasm_i16x8_add(wasm_i16x8_extmul_low_i8x16(c, e), wasm_i16x8_extmul_high_i8x16(c, e)),
                                wasm_i16x8_add(wasm_i16x8_extmul_low_i8x16(d, f), wasm_i16x8_extmul_high_i8x16(d, f)));
      a = wasm_f32x4_add(a, wasm_f32x4_mul(wasm_f32x4_convert_i32x4(wasm_i32x4_extadd_pairwise_i16x8(i)), wasm_f32x4_splat(s[g] * xs[g])));
    }
    s += n;
    z[r] = summe(a) + m->b[r];
  }
}

__attribute__((export_name("heap"))) u8 *heap(void) { return &__heap_base; }
__attribute__((export_name("ergebnisOrt"))) float *ergebnisOrt(void) { return ergebnis; }
/* Nimmt die Stücke in der Reihenfolge der Modelldatei: kommas = Zahlen mit 32 Bit, klein = 4- und 8-Bit-Gewichte */
__attribute__((export_name("einrichten"))) void einrichten(const float *kommas, const u8 *klein, int n) {
  anzahl = n;
  woerter = (const i8 *)klein; klein += n * N;
  orte = (const i8 *)klein; klein += LANG * N;
  wmass = kommas; kommas += n;
  omass = kommas; kommas += LANG;
#define NORM(z) z.g = kommas; kommas += N; z.b = kommas; kommas += N
#define MATRIX(z, a, e) z.aus = a; z.ein = e; z.w = klein; klein += a * e / 2; z.s = kommas; kommas += a * e / G; z.b = kommas; kommas += a
  for (int l = 0; l < SCHICHTEN; l++) {
    NORM(S[l].n1); NORM(S[l].n2);
    MATRIX(S[l].frag, 3 * N, N); MATRIX(S[l].misch, N, N); MATRIX(S[l].auf, INNEN, N); MATRIX(S[l].ab, N, INNEN);
  }
  NORM(ende);
}
/* Was würde das Modell raten, wenn nach Schicht l Schluss wäre? Werte für alle Stücke stehen danach in ergebnis. */
__attribute__((export_name("raten"))) void raten(int l) {
  norm(&ende, stand[l], h);
  runden(h, N);
  const i8 *w = woerter;
  for (int r = 0; r < anzahl; r++) {
    v128_t a = wasm_f32x4_splat(0);
    for (int g = 0; g < N / G; g++, w += G) {
      v128_t c = wasm_v128_load(w), d = wasm_v128_load(w + 16), e = wasm_v128_load(xq + g * G), f = wasm_v128_load(xq + g * G + 16);
      v128_t i = wasm_i32x4_add(wasm_i32x4_add(wasm_i32x4_extadd_pairwise_i16x8(wasm_i16x8_extmul_low_i8x16(c, e)), wasm_i32x4_extadd_pairwise_i16x8(wasm_i16x8_extmul_high_i8x16(c, e))),
                                wasm_i32x4_add(wasm_i32x4_extadd_pairwise_i16x8(wasm_i16x8_extmul_low_i8x16(d, f)), wasm_i32x4_extadd_pairwise_i16x8(wasm_i16x8_extmul_high_i8x16(d, f))));
      a = wasm_f32x4_add(a, wasm_f32x4_mul(wasm_f32x4_convert_i32x4(i), wasm_f32x4_splat(xs[g])));
    }
    ergebnis[r] = summe(a) * wmass[r];
  }
}
__attribute__((export_name("achtungOrt"))) float *achtungOrt(void) { return achtung; }
__attribute__((export_name("standOrt"))) float *standOrt(void) { return stand[0]; }
__attribute__((export_name("schalten"))) void schalten(int bits) { an = bits; }
/* Rechnet ein Wortstück an Stelle p. Mit voll stehen danach die Werte für alle nächsten Stücke in ergebnis. */
__attribute__((export_name("schritt"))) void schritt(int id, int p, int voll) {
  for (int i = 0; i < N; i++) x[i] = woerter[id * N + i] * wmass[id] + orte[p * N + i] * omass[p];
  for (int i = 0; i < N; i++) stand[0][i] = x[i];
  for (int l = 0; l < SCHICHTEN; l++) {
    Schicht *c = &S[l];
    if (!(an >> l & 1)) { for (int i = 0; i < N; i++) stand[l + 1][i] = x[i]; continue; }
    norm(&c->n1, x, h);
    mal(&c->frag, h, q);
    for (int i = 0; i < N; i++) { K[l][p][i] = q[N + i]; V[l][p][i] = q[2 * N + i]; }
    for (int k = 0; k < KOEPFE; k++) {
      float *a = achtung + (l * KOEPFE + k) * LANG, *f = q + k * KOPF, *z = o + k * KOPF, m = -1e30f, s = 0;
      for (int j = 0; j <= p; j++) {
        v128_t d = wasm_f32x4_splat(0);
        const float *u = K[l][j] + k * KOPF;
        for (int i = 0; i < KOPF; i += 4) d = wasm_f32x4_add(d, wasm_f32x4_mul(wasm_v128_load(f + i), wasm_v128_load(u + i)));
        a[j] = summe(d) * .125f;
        if (a[j] > m) m = a[j];
      }
      for (int j = 0; j <= p; j++) s += a[j] = expf_(a[j] - m);
      for (int i = 0; i < KOPF; i++) z[i] = 0;
      for (int j = 0; j <= p; j++) {
        a[j] /= s;
        const float *u = V[l][j] + k * KOPF;
        for (int i = 0; i < KOPF; i++) z[i] += a[j] * u[i];
      }
    }
    mal(&c->misch, o, h);
    for (int i = 0; i < N; i++) x[i] += h[i];
    norm(&c->n2, x, h);
    mal(&c->auf, h, t);
    for (int i = 0; i < INNEN; i++) t[i] = gelu(t[i]);
    mal(&c->ab, t, h);
    for (int i = 0; i < N; i++) stand[l + 1][i] = x[i] += h[i];
  }
  if (voll) raten(SCHICHTEN);
}
