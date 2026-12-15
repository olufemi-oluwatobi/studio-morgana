// The light a surface sees: a studio of soft boxes round the camera, made once per page and blurred for each roughness
// (GGX importance sampling, Karis 2013). Our own; directions: x right, y up, z towards the camera.
// Output: an atlas, 256 wide, six levels of 128 rows (roughness 0, 0.2, … 1), equirectangular, RGBM (range 8).
precision highp float;
uniform vec4 uBoxA[8];   // lon, lat, half width, half height (radians)
uniform vec4 uBoxB[8];   // colour × intensity, edge softness (radians)
uniform int uBoxes;
uniform vec3 uSky, uHorizon, uGround;
out vec4 gtOut;

vec3 studio(vec3 d) {
  float lat = asin(clamp(d.y, -1., 1.)), lon = atan(d.x, d.z);
  vec3 c = d.y > 0. ? mix(uHorizon, uSky, smoothstep(0., .9, d.y)) : mix(uHorizon, uGround, smoothstep(0., .35, -d.y));
  for (int i = 0; i < 8; i++) {
    if (i >= uBoxes) break;
    vec4 a = uBoxA[i], b = uBoxB[i];
    float dl = lon - a.x; dl = dl - 6.2831853 * floor((dl + 3.1415927) / 6.2831853);
    float dx = abs(dl) * cos(lat), dy = abs(lat - a.y);
    c += b.rgb * smoothstep(a.z + b.a, a.z - b.a, dx) * smoothstep(a.w + b.a, a.w - b.a, dy);
  }
  return c;
}
vec3 dirOf(vec2 uv) { float lon = (uv.x - .5) * 6.2831853, lat = (uv.y - .5) * 3.1415927; return vec3(sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat)); }
vec2 hammersley(int i, int n) { uint b = uint(i); b = (b << 16u) | (b >> 16u); b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u); b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u); b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return vec2(float(i) / float(n), float(b) * 2.3283064365386963e-10); }
vec3 sampleGGX(vec2 xi, vec3 n, float a) {
  float phi = 6.2831853 * xi.x, ct = sqrt((1. - xi.y) / (1. + (a * a - 1.) * xi.y)), st = sqrt(1. - ct * ct);
  vec3 up = abs(n.y) < .999 ? vec3(0, 1, 0) : vec3(1, 0, 0), tx = normalize(cross(up, n)), ty = cross(n, tx);
  return normalize(tx * cos(phi) * st + ty * sin(phi) * st + n * ct);
}
void main() {
  vec2 px = gl_FragCoord.xy / vec2(256., 768.); float lv = floor(px.y * 6.); vec2 uv = vec2(px.x, fract(px.y * 6.));
  vec3 n = dirOf(uv); float rough = max(.02, lv / 5.), a = rough * rough;
  vec3 acc = vec3(0.); float wsum = 0.;
  const int N = 160;
  for (int i = 0; i < N; i++) {
    vec3 h = sampleGGX(hammersley(i, N), n, a), l = 2. * dot(n, h) * h - n; float nl = dot(n, l);
    if (nl > 0.) { acc += studio(l) * nl; wsum += nl; }
  }
  vec3 c = acc / max(wsum, 1e-4);
  float m = clamp(max(max(c.r, c.g), max(c.b, 1e-6)) / 8., 1. / 255., 1.); m = ceil(m * 255.) / 255.;
  gtOut = vec4(c / (m * 8.), m);
}
