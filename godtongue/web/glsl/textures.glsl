// Textures for "lay" (docs/textures.md), drawn on the graphics card from open-source shader libraries:
//   glsl-noise (Ashima Arts / Stefan Gustavson simplex and periodic noise), glsl-film-grain (Matt DesLauriers),
//   glsl-halftone (stackgl), glsl-aastep (Matt DesLauriers). All MIT; see web/glsl/LICENSES.md.
// This file is bundled by tools/vendor-glsl.mjs into web/glsl.js; the engine never loads these packages itself.
// Every texture is grey around a neutral value for its blend (mid-grey for overlay and soft light, white for multiply).
precision highp float;

#pragma glslify: snoise2 = require(glsl-noise/simplex/2d)
#pragma glslify: grain = require(glsl-film-grain)
#pragma glslify: halftone = require(glsl-halftone)
#pragma glslify: aastep = require(glsl-aastep)

uniform vec2 uRes;        // the texture's size in pixels
uniform float uScale;     // 1 normal, above 1 coarser, below 1 finer
uniform float uAngle;     // degrees, for halftone and lines
uniform float uSeed;      // which texture: a different seed is a different sheet
uniform int uKind;        // 1 grain, 2 paper, 3 riso, 4 halftone, 5 lines, 6 dust, 7 a picture
uniform sampler2D uImg; uniform vec2 uImgSize;
uniform vec4 uTint;       // a = 0 means none
out vec4 gtOut;

vec2 turn(vec2 p, float deg) { float a = radians(deg), c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * snoise2(p); p = p * 2.03 + 17.1; a *= .5; } return s; }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y), uv = px / uRes, o = vec2(uSeed * 17.13, uSeed * -9.71);
  float s = max(.3, uScale);
  vec3 c = vec3(.5);
  if (uKind == 1) {                       // film grain
    float g = grain(uv, uRes / s, uSeed * 3.7);
    c = vec3(clamp(.5 + (g - .5) * 1.8, 0., 1.));
  } else if (uKind == 2) {                // paper: slow tone, fibres lying every way, and tooth
    float tone = fbm(px / (220. * s) + o) * .10 + fbm(px / (40. * s) + o * 2.) * .05;
    float fib = 0.;
    for (int i = 0; i < 3; i++) { vec2 q = turn(px, float(i) * 61. + uSeed * 13.) / s; float n = snoise2(vec2(q.x / 18., q.y / .9) + o + float(i) * 5.3);
      fib += smoothstep(.68, .92, n) * (i == 1 ? -.16 : .18); }
    float tooth = (grain(uv, uRes / (s * .8), uSeed) - .5) * .16;
    c = vec3(.5 + tone + fib + tooth);
  } else if (uKind == 3) {                // riso: uneven ink, pinholes where it missed, a few dark flecks (near white: multiply)
    float v = .93 + fbm(px / (160. * s) + o) * .04 + (grain(uv, uRes / s, uSeed) - .5) * .10;
    float pin = snoise2(px / (1.6 * s) + o * 3.), fleck = snoise2(px / (2.4 * s) - o * 2.);
    v = mix(v, 1., smoothstep(.80, .86, pin)); v = mix(v, .38, smoothstep(.88, .93, fleck));
    c = vec3(v);
  } else if (uKind == 4) {                // halftone: a dot screen whose dots swell and shrink with a slow tone (near white: multiply)
    float tone = .30 + .14 * fbm(px / (260. * s) + o);
    vec2 st = turn(px, uAngle - 45.) / uRes.y;
    vec3 h = halftone(vec3(1. - tone), st, uRes.y / (9. * s));
    c = vec3(dot(h, vec3(.299, .587, .114)));
  } else if (uKind == 5) {                // scanlines (near white: multiply)
    float y = turn(px, uAngle).y / (4. * s);
    c = vec3(1. - .55 * (1. - aastep(.45, fract(y))));
  } else if (uKind == 6) {                // dust and scratches: light and dark specks, a few long hairlines (mid-grey: overlay)
    float sp = snoise2(px / (1.7 * s) + o), sq = snoise2(px / (2.3 * s) - o * 1.7);
    float v = .5 + .45 * smoothstep(.86, .92, sp) - .40 * smoothstep(.89, .95, sq);
    vec2 q = turn(px, 4. * snoise2(o)) / s;
    float line = 1. - smoothstep(.0, .012, abs(snoise2(vec2(q.x / 1.2, q.y / 420.) + o)));
    float gate = smoothstep(.35, .6, snoise2(vec2(q.x / 9., q.y / 140.) - o));
    v += line * gate * (snoise2(o * 3.1) > 0. ? .3 : -.25);
    c = vec3(v);
  } else if (uKind == 7) {                // a picture, tiled
    c = texture(uImg, px / (uImgSize * s)).rgb;
  }
  if (uTint.a > 0.) c *= mix(vec3(1.), uTint.rgb, uTint.a);
  gtOut = vec4(clamp(c, 0., 1.), 1.);
}
