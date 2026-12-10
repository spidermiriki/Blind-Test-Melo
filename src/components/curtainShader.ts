/* Rideau de théâtre en velours, rendu en WebGL.
   Les plis sont une surface en relief : on en déduit une normale pour l'éclairage
   (projecteur au centre, brillance du velours sur les flancs, ombre dans les creux),
   puis on ajoute les fibres du tissu, l'usure et les ombres portées.
   Les couleurs sortent prémultipliées par l'alpha (la scène reste visible derrière). */

export const VERTEX_SHADER = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`

export const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_res;      // taille du canvas en pixels
uniform float u_scale;   // pixels du canvas par pixel CSS
uniform float u_time;
uniform float u_open;    // 0 = fermé, 1 = ouvert (déjà adouci côté JS)
uniform float u_motion;  // 0 si l'utilisateur préfère moins d'animations

const float PI = 3.14159265;
const vec3 VELVET_DEEP  = vec3(0.16, 0.008, 0.03);
const vec3 VELVET       = vec3(0.66, 0.05, 0.14);
const vec3 VELVET_SHEEN = vec3(1.0, 0.45, 0.48);
const vec3 GOLD         = vec3(0.93, 0.72, 0.34);
const vec3 GOLD_DARK    = vec3(0.36, 0.22, 0.07);

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

// Relief d'un pli : 0 au fond du creux, 1 sur la crête.
float foldHeight(float p) {
  return 0.5 + 0.30 * sin(p) + 0.13 * sin(2.13 * p + 1.3) + 0.06 * sin(4.7 * p + 0.4);
}

float foldSlope(float p) {
  return 0.30 * cos(p) + 0.13 * 2.13 * cos(2.13 * p + 1.3) + 0.06 * 4.7 * cos(4.7 * p + 0.4);
}

// Éclairage du velours à partir du relief.
vec3 velvet(float h, vec3 n, vec3 light, float fiber) {
  float diffuse = max(dot(n, light), 0.0);
  float sheen = pow(1.0 - n.z, 1.6);                           // le velours brille sur les flancs
  float occlusion = mix(0.28, 1.0, smoothstep(0.05, 0.95, h)); // les creux restent sombres
  vec3 col = mix(VELVET_DEEP, VELVET, diffuse) * occlusion;
  col += VELVET_SHEEN * sheen * 0.42 * diffuse;
  return col * (0.86 + 0.26 * fiber);
}

// Lambrequin : festons drapés en haut de la scène, avec un galon doré usé.
vec3 valance(vec2 px, vec2 uv, float yTop, float edge, float f, float spot) {
  float v = yTop / edge;                         // 0 en haut, 1 au bord du feston
  float p = (v * 4.2 + 0.15 * sin(f * PI * 2.0)) * 2.0 * PI;
  float h = foldHeight(p);
  vec3 n = normalize(vec3(0.0, foldSlope(p) * 0.9, 1.0));
  vec3 light = normalize(vec3((0.5 - uv.x) * 0.8, 0.9, 1.0));
  float fiber = fbm(vec2(px.x * 0.35, yTop * 0.08));
  vec3 col = velvet(h, n, light, fiber) * 0.92;
  col *= mix(0.55, 1.0, smoothstep(0.0, 0.12, min(f, 1.0 - f))); // pli de jonction entre festons
  col += col * spot * 0.5;
  if (yTop < 7.0) {
    float wear = fbm(vec2(px.x * 0.08, yTop));
    col = mix(GOLD_DARK, GOLD, 0.35 + 0.2 * sin(px.x * 0.9) + 0.3 * wear) * 0.8;
  }
  return col;
}

// Les deux pans du rideau, ou la scène (transparente) quand ils sont ouverts.
vec4 curtain(vec2 size, vec2 uv, float yTop, float edge, float spot, float t) {
  bool left = uv.x < 0.5;
  float xr = left ? uv.x : 1.0 - uv.x;           // distance au bord de l'écran
  // Largeur d'un pan ouvert : fine sur téléphone, plus généreuse sur grand écran.
  float openWidth = (size.x < 700.0 ? 22.0 : min(size.x * 0.075, 120.0)) / size.x;
  float panel = mix(0.505, openWidth, u_open);   // largeur occupée par un pan
  float s = xr / panel;                          // 0 = côté mur, 1 = bord intérieur du pan
  float underValance = 1.0 - smoothstep(0.0, 70.0, yTop - edge);

  if (s > 1.0) {
    // Scène visible : ombre du rideau ouvert et du lambrequin sur la scène
    float d = (xr - panel) * size.x;
    float side = 0.6 * exp(-d / 60.0) * smoothstep(0.0, 0.3, u_open);
    return vec4(0.0, 0.0, 0.0, max(side, 0.55 * underValance));
  }

  // En se ramassant, le tissu forme quelques gros plis serrés et profonds.
  float gather = 0.505 / panel;
  float folds = 7.0 - 3.5 * u_open;
  float depth = mix(0.9, 2.6, clamp((gather - 1.0) / 5.0, 0.0, 1.0));
  float sway = sin(t * 0.55 + s * 2.3) * 0.18 * (1.0 - uv.y) + sin(t * 0.31 + s * 5.0) * 0.06;
  float p = (s * folds + 0.35 * sin(s * 5.0 + uv.y * 1.6) + sway) * 2.0 * PI;
  p *= mix(1.0, 1.1, uv.y);                      // plis plus serrés vers la tringle

  float h = foldHeight(p);
  float slope = foldSlope(p) * depth * (left ? 1.0 : -1.0);
  vec3 n = normalize(vec3(-slope, 0.0, 1.0));
  vec3 light = normalize(vec3((0.5 - uv.x) * 1.6, 0.55, 1.0));

  // Fibres du velours : stries verticales et grain fin, à taille fixe à l'écran
  float fiber = fbm(vec2(xr * size.x * 0.11, uv.y * 140.0)) * 0.7 + noise(gl_FragCoord.xy * 0.9) * 0.3;
  vec3 col = velvet(h, n, light, fiber);

  // Usure : zones légèrement passées et traces de poussière
  col *= 0.9 + 0.18 * fbm(vec2(xr * 6.0, uv.y * 3.0) + 7.0);
  col = mix(col, col * vec3(0.85, 0.8, 0.78), smoothstep(0.62, 0.8, fbm(vec2(xr * 18.0, uv.y * 9.0))) * 0.35);

  col += col * spot * 0.75;                      // le projecteur réchauffe le centre
  col *= 1.0 - 0.6 * underValance;               // ombre portée du lambrequin
  col *= mix(0.45, 1.0, smoothstep(0.0, 0.16, uv.y)); // le bas du rideau traîne dans l'ombre
  col *= mix(1.0, 0.45, smoothstep(0.975, 1.0, s));    // ourlet du bord intérieur
  return vec4(col, 1.0);
}

void main() {
  vec2 px = gl_FragCoord.xy / u_scale;           // position en pixels CSS
  vec2 size = u_res / u_scale;
  vec2 uv = gl_FragCoord.xy / u_res;             // 0..1, y vers le haut
  float yTop = size.y - px.y;                    // distance au haut de l'écran
  float t = u_time * u_motion;

  // Projecteur : lumière chaude au centre de la scène, en hauteur.
  float spot = exp(-pow(length(vec2((uv.x - 0.5) * size.x / size.y, uv.y - 0.6)) / 0.62, 2.0));

  // Festons du lambrequin
  float f = fract(px.x / 240.0 + 0.5);
  float edge = 46.0 + 40.0 * sin(PI * f);        // bord bas du feston, en pixels depuis le haut
  if (yTop < edge) {
    gl_FragColor = vec4(valance(px, uv, yTop, edge, f, spot), 1.0);
    return;
  }

  vec4 base = curtain(size, uv, yTop, edge, spot, t);

  // Frange de fils dorés sous chaque feston, par-dessus le rideau
  float thread = floor(px.x / 2.5);
  float fringeLen = 15.0 + 5.0 * hash(vec2(thread, 3.0));
  if (yTop < edge + fringeLen) {
    float k = (yTop - edge) / fringeLen;
    float strand = step(0.3, fract(px.x / 2.5));
    float glint = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(px.x * 1.7 + k * 3.0), 2.0);
    vec3 col = mix(GOLD, GOLD_DARK, k * 0.8) * glint * (0.75 + 0.5 * spot);
    base = mix(base, vec4(col, 1.0), strand);
  }

  gl_FragColor = base;
}
`
