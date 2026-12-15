// Blend modes for layers mixed into what is under them (a texture across objects): glsl-blend by Jamie Owen, MIT.
// blendMode(mode, base, blend, opacity), with modes numbered as in glsl-blend/modes.js (BLEND_IDS in the engine).
// Bundled by tools/vendor-glsl.mjs into web/glsl.js.
#pragma glslify: blendMode = require(glsl-blend/all)
#pragma glslify: export(blendMode)
