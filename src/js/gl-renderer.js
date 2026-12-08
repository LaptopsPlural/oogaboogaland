// The WebGL2 renderer: instancing, frustum culling, a shadow map, MSAA, quality tiers and a pixel budget.
// The sky pass draws sun, moon, stars and painted clouds (`clouds` cover in the render options); cloud
// nodes (matrix mode 4) light as soft cartoon cumulus. The sea (`sea` height in the render options; the
// hub and the drop set it to -70) is a sky-pass plane with waves, Fresnel sky, sun glint, foam and horizon
// haze, tinted by the sky. Sun shafts are marched over the sky in the depth on high and medium.
//
// Up to `POINT_LIGHT_CAPACITY` (32) point lights; each tier draws its first 32/20/10. Wind bends any
// geometry with a `sway` strength by the square of local height, and rocks lanterns with `swing` (rock as a
// piece, phase running along the ground). Water and lava are face materials (`face.water = true` or
// `"lava"`, flagged to the shader through the normal's length): level water ripples, falls stream, both
// reflect the sky and glint; lava flows with glowing cracks. `face.lake` is transparent, with small wave
// normals and Fresnel reflection, paired with geometry.glass. Everything animates on the renderer's own clock.
//
// Block detail (seam, tone, grain) applies to every face on its geometry's `voxel` grid (`[unit, ox, oy,
// oz]`, set by `voxelGeometry`, `gridGeometry` and the dressing baker, checked per face at upload and
// flagged by a doubled normal); rock-sized voxels (a quarter metre and up) group into bevelled two-cell
// stones. The composite adds a sky rim, bloom at two radii and one display grade (shoulder, S curve,
// saturation, split tone, vignette, dither). canvas-renderer.js implements the same surface.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { mat4 } = BL.math;
  const { updateWorld, traverseVisible, boundsOf } = BL.scene;
  // Scenes fill up to POINT_LIGHT_CAPACITY lights in priority order; each tier draws only its first `lights`.
  const POINT_LIGHT_CAPACITY = 32;
  // The most upright cylinders a render's `relit` gain lights (`relitBodies`), as the shader's arrays hold.
  const RELIT_MAX = 8;
  const QUALITY = {
    high: { dpr: 1.5, msaa: 2, shadow: 2048, bloom: true, shafts: true, mirror: 1024, mirrorCadence: 1, prepass: true, environment: 128, environmentCadence: 1, lights: 32 },
    medium: { dpr: 1.25, msaa: 2, shadow: 1024, bloom: true, shafts: false, mirror: 768, mirrorCadence: 2, prepass: true, environment: 96, environmentCadence: 2, lights: 20 },
    low: { dpr: 1, msaa: 0, shadow: 512, bloom: false, shafts: false, mirror: 256, mirrorCadence: 4, prepass: true, environment: 64, environmentCadence: 4, lights: 10 }
  };
  const INSTANCE_FLOATS = 20;
  const NO_OBJECT_CLIP = new Float32Array([0, 0, 0, -1]);
  const NO_OBJECT_SLAB = new Float32Array(4);
  // A glossy reflector's capture: its size against the tier's mirror size, and how many frames apart it refreshes on
  // each tier at most. A capture shows the floor as the eye saw it then, so while the eye moves (a turn swings the view
  // round the Ooga) one reused between captures trails the floor; High takes a fresh one every frame.
  const GLOSS_CAPTURE = { size: 0.5, every: { high: 1, medium: 2, low: 2 } };
  // Up to two cone lights (`renderOpts.spotLight`, 12 floats each); a scene that passes one has the second zeroed.
  const NO_SPOT_LIGHT = new Float32Array(24), SPOT_SCRATCH = new Float32Array(24);
  const spotUniform = (spot) => {
    if (spot.length >= 24) return spot;
    SPOT_SCRATCH.fill(0);
    SPOT_SCRATCH.set(spot);
    return SPOT_SCRATCH;
  };
  // The passes a frame's draws are counted under in `stats.info`: shadow map, reflection captures (mirror, glossy
  // reflectors, environment cube), the camera's own pass, and the fullscreen passes after it (bloom, composite).
  const INFO_PASSES = ["shadow", "capture", "main", "post"];
  const GPU_QUERIES = 4, GPU_WINDOW = 60;
  // Debug-only GL call counts and GPU frame time (`?debug=1&glstats=1`). The context's own methods are wrapped, which
  // costs a little on every call, so this never runs on the ordinary debug path the frame-rate floor measures.
  const createGlStats = (gl) => {
    const KEYS = ["programs", "vaoBinds", "attribPointers", "fbBinds", "texBinds", "blits", "bufferData", "bufferSubData", "texUploads", "uniforms", "uploadBytes"];
    const live = {}, last = {};
    for (const key of KEYS) live[key] = last[key] = 0;
    const count = (key, name) => {
      const original = gl[name];
      gl[name] = function () { live[key]++; return original.apply(gl, arguments); };
    };
    count("programs", "useProgram");
    count("vaoBinds", "bindVertexArray");
    count("attribPointers", "vertexAttribPointer");
    count("attribPointers", "vertexAttribIPointer");
    count("fbBinds", "bindFramebuffer");
    count("texBinds", "bindTexture");
    count("blits", "blitFramebuffer");
    for (const name of ["texImage2D", "texSubImage2D", "texImage3D", "texSubImage3D"]) count("texUploads", name);
    for (const name of Object.getOwnPropertyNames(WebGL2RenderingContext.prototype)) if (/^uniform(\d|Matrix)/.test(name)) count("uniforms", name);
    const bufferData = gl.bufferData, bufferSubData = gl.bufferSubData;
    gl.bufferData = function (target, data, usage, srcOffset, length) {
      live.bufferData++;
      const bytes = data?.BYTES_PER_ELEMENT || 1;
      live.uploadBytes += typeof data === "number" ? data : length ? length * bytes : data ? data.byteLength - (srcOffset || 0) * bytes : 0;
      return bufferData.apply(gl, arguments);
    };
    gl.bufferSubData = function (target, offset, data, srcOffset, length) {
      live.bufferSubData++;
      const bytes = data.BYTES_PER_ELEMENT || 1;
      live.uploadBytes += length ? length * bytes : data.byteLength - (srcOffset || 0) * bytes;
      return bufferSubData.apply(gl, arguments);
    };
    // Frame time on the GPU from a small ring of timer queries, read a few frames late; absent where the extension is.
    let ext = null, queries = null, pending = null, write = 0, read = 0, active = false, samples = 0;
    const recent = new Float64Array(GPU_WINDOW);
    const reset = () => {
      ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      queries = ext ? Array.from({ length: GPU_QUERIES }, () => gl.createQuery()) : null;
      pending = new Uint8Array(GPU_QUERIES);
      write = read = samples = 0;
      active = false;
      stats.gpuMs = stats.gpuMsMean = null;
    };
    const stats = {
      last, gpuMs: null, gpuMsMean: null,
      begin: () => {
        if (active) stats.end();
        if (!ext || pending[write]) return;
        gl.beginQuery(ext.TIME_ELAPSED_EXT, queries[write]);
        active = true;
      },
      end: () => {
        if (!active) return;
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending[write] = 1;
        write = (write + 1) % GPU_QUERIES;
        active = false;
      },
      publish: () => {
        for (const key of KEYS) { last[key] = live[key]; live[key] = 0; }
        while (ext && pending[read] && gl.getQueryParameter(queries[read], gl.QUERY_RESULT_AVAILABLE)) {
          if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
            const ms = gl.getQueryParameter(queries[read], gl.QUERY_RESULT) / 1e6;
            recent[samples % GPU_WINDOW] = ms;
            samples++;
            let sum = 0;
            const n = Math.min(samples, GPU_WINDOW);
            for (let i = 0; i < n; i++) sum += recent[i];
            stats.gpuMs = ms;
            stats.gpuMsMean = sum / n;
          }
          pending[read] = 0;
          read = (read + 1) % GPU_QUERIES;
        }
      },
      reset
    };
    reset();
    return stats;
  };
  // MAX_PIXELS caps the pixel ratio to bound buffer memory.
  const MAX_PIXELS = 2.6e6;
  const DEFAULT_LIGHT = { x: 0.45, y: 0.85, z: 0.3 };
  const DEFAULT_SKY = [0.50, 0.52, 0.58];
  const DEFAULT_GROUND = [0.22, 0.20, 0.19];
  const DEFAULT_SUN = [0.80, 0.74, 0.66];
  const DEFAULT_CLEAR = [0.035, 0.035, 0.04];
  const DEFAULT_SHADOW_CENTER = { x: 0, y: 1.5, z: 0 };
  const DEFAULT_MOON = { x: 0, y: -1, z: 0 };
  const DEFAULT_STAR_MATRIX = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const CULL_MARGIN = 1;
  // Frames a shadow caster must hold still before it bakes into the static shadow map; each demotion doubles a
  // record's wait up to 32 times this, so fidgeting crew parts stop costing a rebake every few seconds.
  const SHADOW_SETTLE = 30;
  const MIRROR_EPSILON = 1e-7;
  const UP = { x: 0, y: 1, z: 0 };
  const NORTH_UP = { x: 0, y: 0, z: -1 };
  const CUBE_VIEWS = new Float32Array([1, 0, 0, 0, -1, 0, -1, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, 0, 1, 0, -1, 0, 0, 0, -1, 0, -1, 0]);
  const ZERO4 = new Float32Array([0, 0, 0, 1]);
  const NO_FOG = new Float32Array(3);
  const NO_MATRIX_CAVES = new Float32Array(32);
  const NO_MATRIX_PLANE = new Float32Array(4);
  const DEFAULT_MATRIX_APERTURE = new Float32Array([2.5, 3, 0.5, 0]);
  const NO_MIRROR_RIPPLES = new Float32Array(BL.mirrorRipples.CAPACITY * 4);
  const NO_MIRROR_BODY_WAVES = new Float32Array(BL.mirrorBody.CAPACITY * 4);
  const FOG_OFF = 1e8;
  const LIGHT_EYE = { x: 0, y: 0, z: 0 };
  // A mesh vertex in 32-bit words: its position (3 floats), its unit normal (10:10:10:2), its colour with the normal's
  // length in 32nds (4 bytes; the length marks water, lava, roads, the lake and voxel detail) and its emissive code
  // (1 float). 24 bytes against the 40 of ten floats; a mirror source adds 3 floats and a rig's joint 1.
  const MESH_WORDS = 6;
  const LINE_STRIDE = 12;
  const MATRIX_MASKS = new Int32Array([630678, 497559, 988959, 495513, 1009263, 288049, 456438, 616809]);
  // Projection-weighted rays stay parallel in orthographic views and retain
  // the eye-to-surface direction in perspective, including mirror captures.
  const VIEW_DIRECTION_GLSL = `
uniform vec3 uEye;
uniform vec4 uViewDirection;
vec3 viewTowardEye(vec3 p) {
  return uViewDirection.w * (uEye - p) + uViewDirection.xyz;
}`;
  // Portal modes 6 (circle) and 7 (DSB rectangle) share time, surge and reveal parameters.
  // Keep the wave equation in sync with oogaPortalModels.liquidHeight (Canvas).
  const PORTAL_LIQUID_GLSL = `
float portalDistance(vec2 p, float rectangular) {
  return mix(length(p), max(abs(p.x), abs(p.y)), rectangular);
}
float portalHeight(vec2 p, float time, float surge, float rectangular) {
  float envelope = max(0.0, 1.0 - mix(dot(p, p), max(p.x * p.x, p.y * p.y), rectangular));
  float a = length(p - vec2(0.22, -0.17)), b = length(p - vec2(-0.31, 0.24));
  return envelope * (0.016 * sin(a * 32.0 - time * 4.0) + 0.01 * sin(b * 25.0 - time * 3.0)
    + 0.008 * sin(p.x * 18.0 + p.y * 12.0 + time * 2.0) - surge * 0.32 * envelope);
}
`;
  // Race rigs keep their authored CPU joints and draw their core parts through one bounded mesh.
  const RIG_JOINTS = 9;
  const createRig = (nodes) => {
    if (!nodes.length || nodes.length > RIG_JOINTS) throw new Error("A mesh rig needs one to nine joints");
    // Keep special surfaces in their original draws; the core racer parts use ordinary colored faces.
    for (const node of nodes) {
      const g = node.geometry;
      if (!g || g.lines.length || g.mirrorSource || g.imageSurface || g.reflector || g.clipPlane || g.clipSlab || g.clipSlab2 || g.clipMinY !== undefined || g.clipMaxY !== undefined || g.sway || g.swing || g.glass || g.lakeBody || g.lakeWaves || g.lakeChargeRise || g.lightBeam || g.matrixGlyph || g.portalSurface || g.projective || g.cutawayHide || g.cutawayPreserve || g.matrixRevealBacking || g.matrixLocalGlyphSurface || g.glassOpacity || g.chrome || g.depthOffset) return null;
    }
    const rig = { nodes: nodes.slice(), sources: nodes.map(node => node.geometry), matrices: new Float32Array(RIG_JOINTS * 16), params: new Float32Array(RIG_JOINTS * 4), voxels: new Float32Array(RIG_JOINTS * 4), visibility: new Float32Array(RIG_JOINTS * 3) };
    for (const node of nodes) node.meshRigSource = rig;
    return { verts: [], faces: [], lines: [], meshRig: rig };
  };
  const RIG_GLSL = `
layout(location=8) in float aJoint;
uniform int uRigCount;
uniform int uRigPass;
uniform mat4 uRigMatrices[9];
uniform vec4 uRigParams[9];
uniform vec4 uRigVoxels[9];
uniform vec3 uRigVisibility[9];
mat4 rigMatrix(mat4 ordinary) {
  if (uRigCount == 0) return ordinary;
  int joint = int(aJoint);
  bool visible = uRigPass == 1 ? uRigVisibility[joint].x > 0.5 : uRigPass == 2 ? uRigVisibility[joint].y > 0.5 : uRigVisibility[joint].z > 0.5;
  mat4 m = uRigMatrices[joint];
  return visible ? m : mat4(vec4(0.0), vec4(0.0), vec4(0.0), m[3]);
}
`;
  const MESH_VS = `#version 300 es
precision highp float;
// The depth pre-pass draws these vertices through its own program; invariance keeps both programs' depths equal.
invariant gl_Position;
layout(location=0) in vec3 aPos;
// Packed (MESH_WORDS): the unit normal; the colour, its alpha the normal's length in 32nds, which marks the material;
// the emissive code.
layout(location=1) in vec3 aNormalUnit;
layout(location=2) in vec4 aColorPacked;
layout(location=10) in float aEmissive;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
layout(location=7) in vec4 aParams;
${RIG_GLSL}
uniform vec4 uVoxel;
flat out vec4 vVoxel;
uniform mat4 uViewProj;
uniform mat4 uLightViewProj;
uniform float uCanvasSurface;
${VIEW_DIRECTION_GLSL}
uniform float uWindTime;
uniform float uSway;
uniform float uSwing;
// pool-water.js sends at most 32 world-space wave packets: centre x/z, radius and height.
uniform int uLakeWaveCount;
uniform vec4 uLakeWaves[32];
uniform vec4 uLakeSurface;
uniform vec3 uLakeBasin;
uniform vec4 uLakeWaveEnd;
uniform vec4 uLakeSuction;
uniform vec4 uLakeFlowU;
uniform vec4 uLakeCharge;
uniform float uLakeChargeRise;
// Optional local water body: time, amplitude, stretch, pinch; bend x/z and shape kind.
uniform vec4 uLakeBodyShape;
uniform vec4 uLakeBodyBend;
out vec3 vNormal;
out vec4 vColor;
out vec4 vParams;
out vec4 vShadow;
out vec4 vWorldH;
out vec3 vInstanceFacing;
out vec2 vPortalUV;
out vec4 vPortalView;
${PORTAL_LIQUID_GLSL}
out vec3 vLocal;
out vec3 vLocalNormal;
out float vMatrixSurface;
flat out float vMatrixCave;
flat out float vMatrixPermanentFallback;
flat out float vSmokeOpacity;
// Keep this warp in step with pool-water.js sampleBody for the Canvas renderer.
vec3 lakeBodyWarp(vec3 p) {
  float time = uLakeBodyShape.x, amplitude = uLakeBodyShape.y;
  if (uLakeBodyBend.z > 0.5) {
    float t = clamp(-p.y, 0.0, 1.0), curve = sin(3.14159265359 * t);
    float waist = 1.0 - uLakeBodyShape.w * curve * curve, flutter = amplitude * curve;
    return vec3(p.x * waist + uLakeBodyBend.x * t + flutter * sin(time * 3.4 + t * 8.0), p.y,
      p.z * waist + uLakeBodyBend.y * t + flutter * cos(time * 3.1 - t * 7.0));
  }
  float stretch = uLakeBodyShape.z, k = inversesqrt(stretch);
  vec3 q = vec3(p.x * k, p.y * stretch, p.z * k);
  q.x += uLakeBodyBend.x * p.y * p.y + amplitude * sin(p.y * 5.2 + p.z * 3.1 + time * 3.4);
  q.y += amplitude * 0.55 * sin(p.x * 4.7 - p.z * 3.8 - time * 2.8);
  q.z += uLakeBodyBend.y * p.y * p.y + amplitude * sin(p.y * 4.4 - p.x * 3.6 - time * 3.1);
  return q;
}
void main() {
  vec3 aNormal = aNormalUnit * (aColorPacked.a * (255.0 / 32.0));
  vec4 aColor = vec4(aColorPacked.rgb, aEmissive);
  mat4 m = rigMatrix(mat4(aM0, aM1, aM2, aM3));
  vec4 params = uRigCount > 0 ? uRigParams[int(aJoint)] : aParams;
  vVoxel = uRigCount > 0 ? uRigVoxels[int(aJoint)] : uVoxel;
  bool waterBody = uLakeBodyShape.z > 0.0;
  vec3 pos = waterBody ? lakeBodyWarp(aPos) : aPos;
  vPortalUV = aPos.xz;
  vPortalView = vec4(0.0);
  if (params.z > 5.5) pos.y += portalHeight(aPos.xz, params.x, params.y, step(6.5, params.z));
  vec4 w = m * vec4(pos, 1.0);
  if (params.z > 5.5) {
    vec3 toward = viewTowardEye(w.xyz);
    vPortalView = vec4(dot(toward, normalize(aM0.xyz)), dot(toward, normalize(aM1.xyz)),
      dot(toward, normalize(aM2.xyz)), max(0.001, length(aM0.xyz)));
  }
  // Wind: a geometry with sway bends from its foot, each copy on its own phase from where it stands.
  if (uSway > 0.0) {
    float ph = uWindTime * 1.9 + m[3].x * 0.37 + m[3].z * 0.29;
    w.xz += vec2(0.8, 0.6) * (sin(ph) + 0.35 * sin(ph * 2.3 + 1.7)) * uSway * max(aPos.y, 0.0) * max(aPos.y, 0.0);
  }
  // Swing: lanterns and bulbs on a cable rock in the wind. The phase runs smoothly along the ground, so one
  // lantern moves as a piece while its neighbours a metre off rock out of step with it, like a gust passing.
  if (uSwing > 0.0) {
    float ph = w.x * 0.8 + w.z * 0.6;
    float swing = sin(uWindTime * 1.7 + ph) * 0.045 + sin(uWindTime * 3.3 + ph * 2.1) * 0.012;
    w.x += swing * uSwing;
    w.z += swing * uSwing * 0.55;
    w.y += abs(swing) * uSwing * 0.15;
  }
  vNormal = normalize(mat3(m) * aNormal);
  if (uCanvasSurface > 2.5) vNormal = normalize(transpose(inverse(mat3(m))) * aNormal);
  if (waterBody) {
    // Differentiate along the surface, then account for the model's nonuniform stretch.
    // The original normal still carries the material marker into the fragment shader.
    vec3 n = normalize(aNormal);
    vec3 tangent = normalize(cross(abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n));
    vec3 bitangent = cross(n, tangent);
    vec3 du = lakeBodyWarp(aPos + tangent * 0.002) - lakeBodyWarp(aPos - tangent * 0.002);
    vec3 dv = lakeBodyWarp(aPos + bitangent * 0.002) - lakeBodyWarp(aPos - bitangent * 0.002);
    vec3 warped = cross(du, dv);
    if (dot(warped, warped) > 1e-16) n = normalize(warped);
    vec3 cx = cross(aM1.xyz, aM2.xyz), cy = cross(aM2.xyz, aM0.xyz), cz = cross(aM0.xyz, aM1.xyz);
    float handedness = dot(aM0.xyz, cx) < 0.0 ? -1.0 : 1.0;
    vNormal = normalize(cx * n.x + cy * n.y + cz * n.z) * handedness;
  }
  if ((uLakeWaveCount > 0 || uLakeSurface.z > 0.0) && dot(aNormal, aNormal) > 30.0 && dot(aNormal, aNormal) < 42.0) {
    vec2 radial = w.xz - uLakeSurface.xy;
    float radialLength = length(radial), edge = clamp((uLakeSurface.z - radialLength) / 0.8, 0.0, 1.0);
    float envelope = edge * edge * (3.0 - 2.0 * edge);
    float a = w.x * 0.9 + w.z * 0.5 - uLakeSurface.w * 1.15;
    float b = -w.x * 0.6 + w.z * 1.3 - uLakeSurface.w * 1.7;
    float chop = w.x * 1.7 - w.z * 1.1 - uLakeSurface.w * 2.6;
    float swell = 0.16 * sin(a) + 0.08 * sin(b) + 0.03 * sin(chop);
    float height = swell * envelope;
    vec2 slope = vec2(0.144 * cos(a) - 0.048 * cos(b) + 0.051 * cos(chop), 0.08 * cos(a) + 0.104 * cos(b) - 0.033 * cos(chop)) * envelope;
    slope -= swell * radial * (6.0 * edge * (1.0 - edge) / 0.8 / max(radialLength, 0.0001));
    if (uLakeBasin.x > 0.0) { height *= uLakeBasin.y; slope *= uLakeBasin.y; }
    for (int i = 0; i < 32; i++) {
      if (i >= uLakeWaveCount) break;
      vec4 wave = uLakeWaves[i];
      vec2 delta = w.xz - wave.xy;
      float r = length(delta), q = (r - wave.z) / 0.32;
      if (abs(q) >= 1.0) continue;
      float e = 1.0 - q * q, c = cos(3.14159265359 * q);
      height += wave.w * c * e * e;
      slope += delta * (wave.w * (-3.14159265359 * sin(3.14159265359 * q) * e * e - 4.0 * q * c * e) / 0.32 / max(r, 0.0001));
    }
    if (uLakeBasin.x > 0.0) {
      float t = clamp((uLakeSurface.z - radialLength) / uLakeBasin.x, 0.0, 1.0);
      float fade = t*t*(3.0-2.0*t);
      slope = slope*fade - radial*(6.0*t*(1.0-t)*height/(uLakeBasin.x*max(radialLength,0.0001)));
      height *= fade;
    }
    // Smoothly limit overlapping impacts, including their derivative, to a 40 cm displacement (pool-water.js WAVE_HEIGHT).
    float limit = 1.0 + abs(height) / 0.4;
    if (height > 0.0 && uLakeBasin.z > 0.0) limit += height / uLakeBasin.z;
    height /= limit;
    slope /= limit * limit;
    float endT = clamp(dot(uLakeWaveEnd, w), 0.0, 1.0), fade = endT * endT * (3.0 - 2.0 * endT);
    slope = slope * fade + uLakeWaveEnd.xz * (6.0 * endT * (1.0 - endT) * height);
    height *= fade;
    if (uLakeSuction.w > 0.0) {
      vec2 delta = w.xz - uLakeSuction.xy;
      float r = length(delta), q = clamp(1.0 - r / uLakeSuction.z, 0.0, 1.0);
      height -= uLakeSuction.w * q * q * (3.0 - 2.0 * q);
      slope += delta * (uLakeSuction.w * 6.0 * q * (1.0 - q) / uLakeSuction.z / max(r, 0.0001));
    }
    w.y += height;
    vNormal = normalize(vec3(-slope.x, 1.0, -slope.y)) * sign(aNormal.y);
  }
  if (uLakeChargeRise > 0.0 && uLakeCharge.y > 0.0) {
    vec2 delta = w.xz - uLakeFlowU.xy;
    float distanceAlong = abs(mod(atan(delta.x, delta.y) - uLakeFlowU.z + 6.28318530718, 6.28318530718) * uLakeFlowU.w);
    if (uLakeCharge.z > 2.5) distanceAlong = min(distanceAlong, max(0.0, uLakeCharge.w - distanceAlong));
    float lit = 1.0 - smoothstep(uLakeCharge.x - 0.45, uLakeCharge.x + 0.15, distanceAlong);
    w.y += uLakeChargeRise * uLakeCharge.y * lit;
  }
  vColor = aColor;
  vColor.rgb *= 1.0 - clamp(-params.y, 0.0, 1.0) * 0.88;
  float encoded = max(0.0, -aColor.a - 1.0);
  // Sloping HQ floors keep cave-wave ownership, but their glyphs span the
  // mesh's tiny triangle seams through the same material as the deeper ramp.
  vMatrixPermanentFallback = step(64.0, encoded);
  encoded -= vMatrixPermanentFallback * 64.0;
  float worldSurface = step(32.0, encoded);
  encoded -= worldSurface * 32.0;
  vMatrixSurface = aColor.a < 0.0 ? (1.0 - worldSurface) * (1.0 - vMatrixPermanentFallback) : 0.0;
  vMatrixCave = floor(encoded * 0.5);
  vColor.a = aColor.a < 0.0 ? encoded - vMatrixCave * 2.0 : aColor.a;
  vParams = params;
  vParams.y = max(0.0, params.y);
  vSmokeOpacity = params.z < 0.0 ? -params.z - 1.0 : 1.0;
  vParams.z = max(0.0, params.z);
  vShadow = uLightViewProj * w;
  vWorldH = w;
  vLocal = aPos;
  // Smooth body normals may oppose across a cap; interpolation must not change their material.
  vLocalNormal = waterBody ? vec3(0.0, 6.0, 0.0) : aNormal;
  vInstanceFacing = uRigCount > 0 ? normalize(uRigMatrices[int(aJoint)][2].xyz) : normalize(aM2.xyz);
  gl_Position = uViewProj * w;
  if (params.w != 0.0 && params.z < 5.5) {
    vec3 facing = normalize(aM2.xyz) * sign(params.w);
    if (dot(facing, viewTowardEye(aM3.xyz)) <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
}`;
  // A small set of oriented cave apertures leaves the surrounding hills intact.
  // Underground the same predicate uses a world-height slice across all islands.
  const CUTAWAY_GLSL = `
uniform int uCutCount;
uniform vec4 uCutRegions[8];
uniform vec4 uCutBounds[8];
uniform float uCutawayOpacity;
float cutawayRank() {
  ivec2 pixel = ivec2(gl_FragCoord.xy) & 3;
  int rank = ((pixel.x & 1) ^ (pixel.y & 1)) * 8 + (pixel.y & 1) * 4
    + (((pixel.x >> 1) & 1) ^ ((pixel.y >> 1) & 1)) * 2 + ((pixel.y >> 1) & 1);
  return (float(rank) + 0.5) / 16.0;
}
bool cutaway(vec3 p, float opacity) {
  // Ordered coverage shares one fade across colour, depth and shadows,
  // without sorting transparent clouds or changing their shared instances.
  opacity *= uCutawayOpacity;
  if (opacity < 1.0 && cutawayRank() >= opacity) return true;
  if (p.y > uClipMaxY) return true;
  for (int i = 0; i < 8; i++) {
    if (i >= uCutCount) break;
    vec4 r = uCutRegions[i], b = uCutBounds[i];
    vec2 d = p.xz - r.xy;
    vec2 local = vec2(d.x * r.z - d.y * r.w, d.x * r.w + d.y * r.z);
    if (p.y > b.z && abs(local.x) < b.x && abs(local.y) < b.y && cutawayRank() < b.w) return true;
  }
  return false;
}
bool cutaway(vec3 p) {
  return cutaway(p, 1.0);
}`;
  const FOLIAGE_UV_GLSL = `
vec2 foliageUV(vec3 local, vec3 normal, vec3 lower, vec3 upper) {
  vec3 p = (local - lower) / max(upper - lower, vec3(0.000001));
  vec3 n = abs(normal);
  vec2 uv; float tile;
  if (n.y > n.x && n.y > n.z) { uv = p.xz; tile = 2.0; }
  else if (n.x > n.z) { uv = p.zy; tile = 1.0; }
  else { uv = p.xy; tile = 0.0; }
  uv = (uv * 126.0 + 1.0) / 128.0;
  return vec2((uv.x + tile) / 3.0, 1.0 - uv.y);
}`;
  const FOLIAGE_SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
uniform mat4 uLightViewProj;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vLocalNormal;
void main() {
  vec4 world = mat4(aM0, aM1, aM2, aM3) * vec4(aPos, 1.0);
  vWorld = world.xyz; vLocal = aPos; vLocalNormal = aNormal;
  gl_Position = uLightViewProj * world;
}`;
  const FOLIAGE_SHADOW_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vLocal;
in vec3 vLocalNormal;
uniform float uClipMinY;
uniform vec4 uObjectClip;
uniform sampler2D uCanvasImage;
uniform vec3 uCanvasAtlasMin;
uniform vec3 uCanvasAtlasMax;
${FOLIAGE_UV_GLSL}
void main() {
  if (vWorld.y < uClipMinY || dot(uObjectClip, vec4(vWorld, 1.0)) > 0.0) discard;
  if (texture(uCanvasImage, foliageUV(vLocal, vLocalNormal, uCanvasAtlasMin, uCanvasAtlasMax)).a <= 0.5) discard;
}`;
  const MESH_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vNormal;
in vec4 vColor;
in vec4 vParams;
in vec4 vShadow;
// A projective geometry's matrices carry a last row, so its world position arrives homogeneous; main divides
// it out under uProjective alone, and every affine draw keeps the position it always had.
in vec4 vWorldH;
uniform float uProjective;
vec3 vWorld;
in vec3 vInstanceFacing;
in vec2 vPortalUV;
in vec4 vPortalView;
${PORTAL_LIQUID_GLSL}
in vec3 vLocal;
// Revisioned canvases retain ordinary surface lighting, emission, fog and Matrix behavior.
uniform float uCanvasSurface;
uniform float uCanvasFeed;
uniform float uCanvasBlend;
uniform sampler2D uCanvasPrevious;
uniform sampler2D uCanvasImage;
uniform vec4 uCanvasRect;
uniform vec3 uCanvasCurve;
uniform vec3 uCanvasBackground;
uniform vec2 uCanvasScale;
uniform ivec4 uRainShifts[18];
uniform vec4 uRainLayout;
uniform vec4 uRainContact[2];
uniform float uCanvasAtlas;
uniform vec3 uCanvasAtlasMin;
uniform vec3 uCanvasAtlasMax;
in vec3 vLocalNormal;
${FOLIAGE_UV_GLSL}
vec4 canvasColor() {
  if (uCanvasAtlas > 0.5) return texture(uCanvasImage, foliageUV(vLocal, vLocalNormal, uCanvasAtlasMin, uCanvasAtlasMax));
  vec2 local = vLocal.xy;
  if (uCanvasCurve.x > 0.0) local = vec2(atan(vLocal.x, uCanvasCurve.x - vLocal.z) * uCanvasCurve.x - uCanvasCurve.y, vLocal.y - uCanvasCurve.z);
  vec2 uv = (local - uCanvasRect.xy) / uCanvasRect.zw;
  if(uCanvasCurve.x == -2.0){
    ivec2 size=textureSize(uCanvasImage,0);
    ivec2 p=clamp(ivec2(vec2(uv.x,1.0-uv.y)*vec2(float(size.x),uRainLayout.y)),
      ivec2(0),ivec2(size.x-1,int(uRainLayout.y)-1));
    vec2 pixel=vec2(p)+0.5;
    int column=p.x/6;
    p.y=(p.y+uRainShifts[column/4][column%4])%int(uRainLayout.x);
    vec3 ink=texelFetch(uCanvasImage,p,0).rgb;
    if(uRainLayout.w>0.0){
      vec3 ice=texelFetch(uCanvasImage,p+ivec2(0,int(uRainLayout.x)),0).rgb;
      ink=mix(ink,ice,clamp((uRainLayout.z-vWorld.z)*uRainLayout.w,0.0,1.0));
      if(vWorld.z>uCanvasCurve.y && uCanvasCurve.z>0.0){
        int band=2*int(uRainLayout.x), height=size.y-band;
        float depth=clamp(1.0-(vWorld.z-uCanvasCurve.y)*uCanvasCurve.z,0.,1.);
        vec4 wash=texelFetch(uCanvasImage,ivec2(p.x,band+min(int(depth*float(height)),height-1)),0);
        ink=mix(ink,wash.rgb,wash.a);
      }
    }else for(int i=0;i<2;i++){
      vec4 c=uRainContact[i];
      float r=distance(pixel,c.xy)/max(c.z,0.001);
      float outer=clamp((r-.45)/.55,0.,1.);
      float inner=clamp(r/.45,0.,1.);
      vec3 tint=mix(vec3(121,232,255),vec3(33,166,240),inner)/255.;
      ink=mix(ink,tint,c.w*mix(.78,.36,inner)*(1.-outer));
    }
    return vec4(ink,1.);
  }
  vec4 color = texture(uCanvasImage, vec2(uv.x, mix(1.0 - uv.y, uv.y, uCanvasFeed)) * uCanvasScale);
  if (uCanvasBlend > 0.0) color = mix(color, texture(uCanvasPrevious, uv * uCanvasScale), uCanvasBlend);
  color.rgb = mix(uCanvasBackground, color.rgb, color.a);
  return color;
}
in float vMatrixSurface;
flat in float vMatrixCave;
flat in float vMatrixPermanentFallback;
flat in float vSmokeOpacity;
uniform vec3 uLightDir;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uSun;
uniform float uDirectStrength;
uniform float uAmbientFloor;
// The render's relit gain on everything inside its upright cylinders (x, z, radius, bottom; top).
uniform float uRelit;
uniform int uRelitCount;
uniform vec4 uRelitA[8];
uniform float uRelitTop[8];
uniform float uDiffuseFloor;
uniform float uShadowStrength;
uniform float uShadowFloor;
uniform float uShadowBias;
uniform sampler2DShadow uShadow;
uniform float uShadowTexel;
uniform vec4 uLights[64];
uniform int uLightCount;
uniform vec4 uSpotLight[6];
${VIEW_DIRECTION_GLSL}
uniform vec3 uFog;
uniform vec2 uFogRange;
// The share of the fog a geometry takes off itself (its fogPierce), so a glowing thing shows through haze.
uniform float uFogPierce;
// xyz follows the played character; w enables the room's fluorescence and visibility falloff.
uniform vec4 uBlacklight;
uniform vec4 uMatrixParams;
uniform vec3 uMatrixOrigin;
uniform float uMatrixGlyph;
// Glass: below 1, a geometry drawn in the glass pass is that see-through, and thicker toward its silhouette.
uniform float uGlass;
uniform float uLakeFlowEnabled;
uniform vec4 uLakeFlowU;
uniform vec4 uLakeFlowV;
uniform vec4 uLakeCharge;
uniform vec2 uLakeChargeCenter;
uniform vec4 uLakeClear;
uniform vec3 uLakeBasin;
uniform vec4 uLakeOcclude;
uniform vec2 uLightBeam;
uniform float uMatrixCave;
uniform vec4 uMatrixCaves[8];
uniform vec4 uMatrixCaveBounds[8];
uniform float uMatrixCaveNear;
uniform float uMatrixPermanentCave;
uniform vec4 uMatrixPermanentPlane;
uniform vec4 uMatrixPermanentAperture;
uniform float uMatrixLivingGlobal;
uniform sampler2D uMatrixGlyphTex;
uniform int uMatrixSamples;
uniform float uClipMinY;
uniform float uClipMaxY;
uniform vec4 uObjectClip;
// A geometry's clipSlab (n, d) keeps |dot(n, p) + d| <= 1; zeros keep everything.
uniform vec4 uObjectSlab;
uniform vec4 uObjectSlab2;
${CUTAWAY_GLSL}
uniform float uMatrixGlyphOpacity;
uniform float uGlassOpacity;
// How strongly reflective glass pales toward a glancing view (a geometry's \`glassGrazing\`, 1 unless it says).
uniform float uGlassGrazing;
// Polished interior metal: an analytic ceiling/wall/floor environment, no capture.
uniform float uChrome;
uniform vec2 uFrostZ;
flat in vec4 vVoxel;
uniform float uWindTime;
#ifdef MATRIX_SAMPLE_INTERPOLATION
vec2 matrixSampleOffsets[4];
#endif
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
float matrixHash(int n) {
  uint x = uint(n);
  x ^= x >> 16;
  x *= 2146121005u;
  x ^= x >> 15;
  x *= 2221713035u;
  x ^= x >> 16;
  return float(x >> 8) / 16777216.0;
}
float matrixPixelCoverage(vec2 p, vec2 halfSize, vec2 footprint) {
#ifdef MATRIX_SAMPLE_INTERPOLATION
  if (uMatrixSamples > 1) {
    float covered = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= uMatrixSamples) break;
      covered += all(lessThanEqual(abs(p + matrixSampleOffsets[i]), halfSize)) ? 1.0 : 0.0;
    }
    return covered / float(uMatrixSamples);
  }
#endif
  vec2 lo = max(p - footprint * 0.5, -halfSize);
  vec2 hi = min(p + footprint * 0.5, halfSize);
  vec2 covered = max(hi - lo, vec2(0.0)) / footprint;
  return covered.x * covered.y;
}
float matrixGlyphAt(vec3 n, float flow, out float glow, out float tip, out float palette, out float sideMix, out float sideShade) {
  const float streamPitch = 0.12;
  const float glyphGap = 0.13;
  const float pixelPitch = 0.021;
  const float pixelSize = 0.016;
  vec3 viewDir = normalize(viewTowardEye(vWorld));
  float viewNormal = max(abs(dot(viewDir, n)), 0.08);
  vec3 glyphWorld = vWorld + viewDir * (0.015 / viewNormal);
  vec3 rel = glyphWorld - uMatrixOrigin;
  flow = length(rel.xz);
  vec3 worldDx = dFdx(vWorld), worldDy = dFdy(vWorld);
  vec3 an = abs(n);
  float streamGrid;
  float localCross;
  float travelCoord;
  vec3 crossAxis;
  vec3 flowAxis;
  int stream;
  if (an.y >= an.x && an.y >= an.z) {
    vec2 radial = flow > 0.0001 ? rel.xz / flow : vec2(1.0, 0.0);
    crossAxis = vec3(-radial.y, 0.0, radial.x);
    flowAxis = vec3(radial.x, 0.0, radial.y);
    float angle = atan(rel.z, rel.x);
    float level = clamp(ceil(log2(max(flow, 0.75) / 0.75)), 0.0, 6.0);
    int rayCount = int(32.0 * exp2(level));
    float rayStep = 6.28318530718 / float(rayCount);
    int ray = int(floor((angle + 3.14159265359) / rayStep + 0.5));
    int wrappedRay = ray % rayCount;
    if (wrappedRay < 0) wrappedRay += rayCount;
    stream = wrappedRay * (2048 / rayCount);
    float centerAngle = float(ray) * rayStep - 3.14159265359;
    localCross = atan(sin(angle - centerAngle), cos(angle - centerAngle)) * flow;
    streamGrid = float(stream);
    travelCoord = flow;
  } else if (an.x >= an.z) {
    crossAxis = vec3(0.0, 0.0, -sign(n.x));
    flowAxis = vec3(0.0, 1.0, 0.0);
    streamGrid = glyphWorld.z / streamPitch;
    stream = int(floor(streamGrid));
    localCross = (fract(streamGrid) * streamPitch - streamPitch * 0.5) * -sign(n.x);
    travelCoord = -glyphWorld.y;
  } else {
    crossAxis = vec3(sign(n.z), 0.0, 0.0);
    flowAxis = vec3(0.0, 1.0, 0.0);
    streamGrid = glyphWorld.x / streamPitch;
    stream = int(floor(streamGrid));
    localCross = (fract(streamGrid) * streamPitch - streamPitch * 0.5) * sign(n.z);
    travelCoord = -glyphWorld.y;
  }
  int rank = int(floor(matrixHash(stream + 7) * 8.0));
  glow = tip = palette = sideMix = 0.0;
  sideShade = 1.0;
  if (float(rank) >= uMatrixParams.w * 8.0) return 0.0;
  float streamSeed = matrixHash(stream);
  float speed = 0.56 + matrixHash(stream + 19) * 0.64;
  int trainLength = 7 + int(floor(streamSeed * 6.0));
  int gapLength = 2 + int(floor(matrixHash(stream + 41) * 5.0));
  int sequence = trainLength + gapLength;
  float phase = matrixHash(stream + 73) * float(sequence) * glyphGap;
  float movingGrid = (travelCoord - uMatrixParams.z * speed - phase) / glyphGap;
  int flowCell = int(floor(movingGrid));
  int trainPosition = flowCell % sequence;
  if (trainPosition < 0) trainPosition += sequence;
  if (trainPosition >= trainLength) return 0.0;
  float trail = float(trainPosition + 1) / float(trainLength);
  glow = (0.58 + matrixHash(stream + 101) * 0.36) * (0.48 + trail * 0.52);
  tip = trainPosition == trainLength - 1 ? 1.0 : trainPosition == trainLength - 2 ? 0.55 : 0.0;
  vec2 local = vec2(localCross, fract(movingGrid) * glyphGap - glyphGap * 0.5);
  if (an.y < max(an.x, an.z)) local.y = -local.y;
  vec2 footprint = max(abs(vec2(dot(worldDx, crossAxis), dot(worldDx, flowAxis)))
    + abs(vec2(dot(worldDy, crossAxis), dot(worldDy, flowAxis))), vec2(0.00001));
#ifdef MATRIX_SAMPLE_INTERPOLATION
  for (int i = 0; i < 4; i++) {
    if (i >= uMatrixSamples) break;
    vec4 sampleWorld = interpolateAtSample(vWorldH, i);
    vec3 offset = (uProjective > 0.5 ? sampleWorld.xyz / sampleWorld.w : sampleWorld.xyz) - vWorld;
    matrixSampleOffsets[i] = vec2(dot(offset, crossAxis), dot(offset, flowAxis));
  }
#endif
  vec2 slope = vec2(dot(viewDir, crossAxis), dot(viewDir, flowAxis)) / viewNormal;
  vec2 middle = local;
  ivec2 nearest = ivec2(floor(vec2(middle.x / pixelPitch + 2.0, 3.0 - middle.y / pixelPitch)));
  int version = int(floor(uMatrixParams.z * 20.0));
  int glyph = (abs(stream * 73 + flowCell * 151) + version) & 7;
  palette = float(glyph & 1);
  float coverage = 0.0, frontCoverage = 0.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 pixel = nearest + ivec2(dx, dy);
      if (pixel.x < 0 || pixel.x >= 4 || pixel.y < 0 || pixel.y >= 6) continue;
      float mask = texelFetch(uMatrixGlyphTex, ivec2(glyph * 6 + 1 + pixel.x, 5 - pixel.y), 0).r;
      if (mask == 0.0) continue;
      vec2 center = vec2((float(pixel.x) - 1.5) * pixelPitch, (2.5 - float(pixel.y)) * pixelPitch);
      coverage += matrixPixelCoverage(middle - center, vec2(pixelSize * 0.5) + abs(slope) * 0.005, footprint);
      frontCoverage += matrixPixelCoverage(local + slope * 0.005 - center, vec2(pixelSize * 0.5), footprint);
    }
  }
  coverage = min(coverage, 1.0);
  sideMix = clamp(1.0 - frontCoverage / max(coverage, 0.00001), 0.0, 1.0);
  vec3 sideNormal = abs(slope.x) >= abs(slope.y)
    ? crossAxis * (slope.x < 0.0 ? -1.0 : 1.0)
    : flowAxis * (slope.y < 0.0 ? -1.0 : 1.0);
  sideShade = 0.7 + max(dot(sideNormal, uLightDir), 0.0) * 0.22 + max(dot(sideNormal, viewDir), 0.0) * 0.08;
  return coverage;
}
float shadowAt(vec3 p, float bias) {
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  // Nine adjacent bilinear depth comparisons form four texel weights per axis:
  // 1-f, 1, 1, f. Combine each adjacent pair in hardware, with the same 3x3 footprint.
  vec2 f = fract(p.xy / uShadowTexel - 0.5);
  vec2 lo = p.xy + (1.0 / (2.0 - f) - 1.0 - f) * uShadowTexel;
  vec2 hi = p.xy + (1.0 + f / (1.0 + f) - f) * uShadowTexel;
  vec2 weight = (1.0 + f) / 3.0;
  float depth = p.z - bias;
  return mix(mix(texture(uShadow, vec3(lo, depth)), texture(uShadow, vec3(hi.x, lo.y, depth)), weight.x),
             mix(texture(uShadow, vec3(lo.x, hi.y, depth)), texture(uShadow, vec3(hi, depth)), weight.x), weight.y);
}
vec3 lightFactorAt(vec3 n) {
  float lam = dot(n, uLightDir);
  float ndl = max(max(lam, 0.0), uDiffuseFloor);
  vec3 sp = (uProjective > 0.5 ? vShadow.xyz / vShadow.w : vShadow.xyz) * 0.5 + 0.5;
  float bias = max(uShadowBias * (1.0 - ndl), uShadowBias * 0.32);
  vec3 factor = max(mix(uGround, uSky, n.y * 0.5 + 0.5), vec3(uAmbientFloor));
  // Cartoon sun: part Lambert, part a soft two-tone ramp, so every side that sees the sun reads as one bright
  // coat of paint and the terminator rolls off rather than grading each face its own shade.
  float toon = max(mix(ndl, smoothstep(-0.05, 0.45, lam), 0.45), uDiffuseFloor);
  float lit = 1.0;
  if (uShadowStrength != 0.0 && uShadowFloor != 1.0 && uDirectStrength != 0.0 && toon != 0.0)
    lit = mix(1.0, max(shadowAt(sp, bias), uShadowFloor), uShadowStrength);
  factor += uSun * toon * uDirectStrength * lit;
  // Painted shadows: what the sun misses takes a cool violet fill instead of only going dark.
  factor += vec3(0.05, 0.04, 0.11) * uDirectStrength * (1.0 - lit * toon);
  for (int i = 0; i < 32; i++) {
    if (i >= uLightCount) break;
    vec4 lp = uLights[i * 2];
    vec3 ld = lp.xyz - vWorld;
    float d2 = dot(ld, ld);
    if (lp.w <= 0.0 || d2 >= lp.w * lp.w) continue;
    float dist = sqrt(d2);
    float a = clamp(1.0 - dist / lp.w, 0.0, 1.0);
    if (uLights[i * 2 + 1].a > 0.5) a = 0.72 * (1.0 - smoothstep(0.2, 1.0, dist / lp.w));
    else a *= a;
    factor += uLights[i * 2 + 1].rgb * a * max(dot(n, ld), 0.0) / max(dist, 0.0001);
  }
  for (int s = 0; s < 6; s += 3) {
    if (uSpotLight[s].w <= 0.0) continue;
    vec3 toSurface = vWorld - uSpotLight[s].xyz;
    float dist = length(toSurface);
    if (dist > 0.0001 && dist < uSpotLight[s].w) {
      vec3 direction = toSurface / dist;
      float cone = smoothstep(uSpotLight[s + 1].w, uSpotLight[s + 2].w, dot(direction, uSpotLight[s + 1].xyz));
      float fade = 1.0 - dist / uSpotLight[s].w;
      float energy = cone * fade * fade / (1.0 + 0.005 * dist * dist);
      factor += uSpotLight[s + 2].rgb * energy * max(dot(n, -direction), 0.0);
    }
  }
  return factor;
}
float cellHash(ivec3 c) {
  uint x = uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(c.z) * 83492791u;
  x ^= x >> 16;
  x *= 2146121005u;
  x ^= x >> 15;
  return float(x >> 8) / 16777216.0;
}
// Voxel geometry carries its grid (unit, origin) so merged runs still read as built blocks. Walls are coursed
// stone: a joint under every course and stone ends at a length each course draws for itself (one to three
// blocks), with a tone per stone; floors and roofs carry no joints at all, only a soft tone per block, so open
// ground never shows a grid. Every layer fades out before its cells shrink under a few pixels.
float voxelDetail() {
  // Faces on the grid carry a doubled normal (see buildMeshPart); water and lava carry longer ones.
  float nl = dot(vLocalNormal, vLocalNormal);
  if (vVoxel.x <= 0.0 || nl < 2.0 || nl > 6.0) return 1.0;
  vec3 ln = normalize(vLocalNormal);
  vec3 c = (vLocal - vVoxel.yzw) / vVoxel.x;
  vec3 an = abs(ln);
  vec3 block = floor(c - ln * 0.5);
  if (an.y > 0.5) {
    float px = max(fwidth(c.x), fwidth(c.z));
    ivec3 cell = ivec3(block);
    float tone = (cellHash(cell) - 0.5) * 0.045 * (1.0 - smoothstep(0.25, 0.9, px));
    ivec2 sub = ivec2(floor(fract(c.xz) * 4.0));
    float grain = (cellHash(cell * 5 + ivec3(sub, sub.x + sub.y * 4)) - 0.5) * 0.022 * (1.0 - smoothstep(0.04, 0.2, px));
    return 1.0 + tone + grain;
  }
  bool facesX = an.x > an.z;
  // Rock voxels (a quarter metre and up) are grouped four to a stone side, a metre a course, so cliffs read as
  // big pillowed blocks.
  float k = vVoxel.x >= 0.2 ? 4.0 : 1.0;
  float along = (facesX ? c.z : c.x) / k, up = c.y / k;
  int plane = int(facesX ? block.x : block.z) * 7 + (facesX ? 1 : 2);
  float px = max(fwidth(along), fwidth(up));
  int course = int(floor(up));
  float w = 1.0 + floor(cellHash(ivec3(course, plane, 11)) * 3.0);
  float a = (along + floor(cellHash(ivec3(course, plane, 23)) * 3.0)) / w;
  ivec3 stone = ivec3(int(floor(a)), course, plane);
  float tone = (cellHash(stone) - 0.5) * 0.08 * (1.0 - smoothstep(0.3, 1.0, px));
  ivec2 sub = ivec2(floor(fract(vec2(along, up)) * 4.0));
  float grain = (cellHash(ivec3(block) * 5 + ivec3(sub, sub.x + sub.y * 4)) - 0.5) * 0.025 * (1.0 - smoothstep(0.04, 0.2, px));
  // Some course joints are left out, so stones stand one or two courses tall and the face reads as rock.
  float fu = fract(up), fa = fract(a) * w;
  float below = cellHash(ivec3(course, plane, 31)) < 0.4 ? 9.0 : fu;
  float above = cellHash(ivec3(course + 1, plane, 31)) < 0.4 ? 9.0 : 1.0 - fu;
  float edge = min(min(below, above), min(fa, w - fa));
  float seam = (1.0 - smoothstep(0.04, 0.04 + px * 1.5, edge)) * (1.0 - smoothstep(0.05, 0.18, px));
  // Rock stones are pillowed: a lit top lip, a shaded underside and darker ends, rolling in over a wide band so
  // every block reads as rounded, cartoon stone.
  float bevel = 0.0;
  if (k > 1.5) {
    float lip = 1.0 - smoothstep(0.0, 0.3, above), under = 1.0 - smoothstep(0.0, 0.3, below), ends = 1.0 - smoothstep(0.0, 0.22, min(fa, w - fa));
    bevel = (lip * 0.14 - under * 0.15 - ends * 0.07) * (1.0 - smoothstep(0.08, 0.3, px));
  }
  // Seams belong to masonry: fine voxels (faces, hands, props, trim) keep only a whisper of one, so small
  // things read smooth and painted rather than gridded.
  return 1.0 + tone + grain + bevel - seam * 0.13 * clamp(vVoxel.x / 0.25, 0.15, 1.0);
}
float hash21(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Frost grows from several cold corners. The warped crystal field is in model space so
// a moving block carries its grain around bevels. Only its distance down the track changes.
void frostSurface(inout vec3 base, inout float emission, float progress) {
  vec3 p = vLocal;
  vec2 q = vec2(p.x + .51*p.z, p.y - .68*p.z);
  float coarse = vnoise(q*4.3 + vec2(7.4,3.1));
  vec2 grain = q + .09*vec2(coarse, vnoise(q*5.1+13.7));
  float ribs = abs(fract(dot(grain,vec2(4.2,7.3)))-.5);
  float barbs = abs(fract(15.0*grain.x - 9.0*grain.y + 2.7*ribs)-.5);
  float fine = 1.0-smoothstep(.20,.75,fwidth(grain.x)*15.0+fwidth(grain.y)*9.0);
  float crystal = max(1.0-smoothstep(.015,.11,ribs),
                      (1.0-smoothstep(.02,.14,barbs))*(1.0-smoothstep(.08,.42,ribs)))*fine;
  float first = length((p-vec3(-.46,-.47,-.44))*vec3(.72,.94,.67));
  float second = .12+length((p-vec3(.46,-.33,.41))*vec3(.82,1.0,.73));
  float third = .35+length((p-vec3(.38,.47,-.40))*vec3(.92,.93,.72));
  float depth = min(first,min(second,third)) + .29*(coarse-.5)
              + .082*(vnoise(grain*15.0)-.5) - .054*crystal;
  float age = mix(-.24,1.62,progress)-depth;
  float cover = smoothstep(-.055,.14,age);
  float haze = smoothstep(-.14,-.015,age)*(1.0-cover);
  vec3 glass = mix(vec3(.26,.55,.70),vec3(.69,.87,.92),.24+.44*coarse+.27*max(vLocalNormal.y,0.0));
  glass += (.085+.10*(1.0-smoothstep(.03,.32,age)))*crystal;
  // A warm inclusion remains behind the frost, continuous across the bevels.
  float ember = 1.0-smoothstep(.06,.24,length(q-vec2(.06,-.05))+.08*(coarse-.5));
  glass=mix(glass,vec3(.98,.55,.16),.64*ember);
  base = mix(mix(base,vec3(.80,.87,.87),.47*haze),glass,cover);
  emission = mix(emission,.39+.07*crystal,cover);
}
// Water: level faces ripple under two drifting noise fields, steep faces fall in streaks; both reflect the sky
// by Fresnel and glint in the sun, and the brightest crests reach the bloom.
// Offshore swells catch the moon in a broken path. Filter slopes smaller than a pixel
// at grazing angles to keep kilometre-long water quiet at the horizon.
vec3 moonlitWater(out vec3 bright) {
  vec2 p=vWorld.xz, footprint=fwidth(p);
  float t=uWindTime, sweep=sin(dot(p,vec2(.17,.28))-.64*t);
  float longWave=cos(dot(p,vec2(.29,-.14))+.55*t+.65*sweep);
  float chop=cos(dot(p,vec2(.54,1.12))-.92*t+.8*longWave);
  float fine=1.0-smoothstep(.2,2.6,max(footprint.x,footprint.y));
  float swell=1.0-smoothstep(2.0,16.0,max(footprint.x,footprint.y));
  vec3 n=normalize(vec3(swell*(.10*longWave+.05*sweep)+fine*.052*chop,1.0,
      swell*(.07*sweep-.065*longWave)+fine*.11*chop));
  vec3 eye=normalize(uEye-vWorld),h=normalize(eye+uLightDir);
  float fres=pow(1.0-clamp(dot(n,eye),0.0,1.0),3.0);
  float glint=pow(max(dot(n,h),0.0),170.0)*swell;
  vec3 body=vec3(.065,.26,.285)*(.91+.09*longWave*swell);
  float crest=smoothstep(.55,.98,.5+.5*cos(dot(p,vec2(.48,1.35))+.67*t
    +3.4*vnoise(p*.31+vec2(t*.065,0.0))+1.4*sweep));
  vec3 reflected=vec3(.105,.195,.225)+vec3(.055,.095,.105)*swell*(.5+.5*longWave)
    +vec3(.08,.16,.17)*fine*crest;
  bright=vec3(.30,.38,.42)*glint;
  return mix(body,reflected,fres)+vec3(.53,.69,.74)*glint;
}
vec3 waterShade(vec3 lit, vec3 n, out vec3 bright) {
  float t = uWindTime;
  bool fall = abs(n.y) < 0.6;
  vec2 q = fall ? vec2(dot(vWorld.xz, normalize(vec2(-n.z, n.x) + 1e-5)) * 2.2, vWorld.y * 0.9 + t * 3.2) : vWorld.xz * 0.45 + vec2(t * 0.06, t * 0.04);
  float a = vnoise(q), b = vnoise(q * 2.3 + vec2(5.2, 1.3) - t * 0.05);
  vec3 wn = fall ? n : normalize(vec3((a - 0.5) * 0.5, 1.0, (b - 0.5) * 0.5));
  vec3 v = normalize(uEye - vWorld), r = reflect(-v, wn);
  float fres = 0.12 + 0.88 * pow(1.0 - max(dot(v, wn), 0.0), 4.0);
  vec3 skyc = uSky * (0.9 + 0.5 * clamp(r.y, 0.0, 1.0)) + uSun * uDirectStrength * 0.15;
  vec3 col = mix(lit, skyc, fres * 0.65);
  float glint = pow(max(dot(r, uLightDir), 0.0), 120.0) * uDirectStrength;
  float foam = fall ? smoothstep(0.5, 0.85, vnoise(q * vec2(1.0, 0.25))) : smoothstep(0.72, 0.8, a * 0.6 + b * 0.4);
  col += uSun * glint * 2.0 + vec3(0.85, 0.95, 1.0) * foam * (fall ? 0.55 : 0.2);
  bright = uSun * glint * 1.2 + vec3(foam * (fall ? 0.15 : 0.05));
  return col;
}
// The casino spillway frays along its rivulets. Sample the same type as the mirror
// in world metres, so adjoining faces and the whale's moving surge agree.
vec3 codefall(vec3 lit, vec3 n, out vec3 bright, out float alpha) {
  float depth = max(0.0, -vWorld.y);
  float across = (vWorld.x + vWorld.z) / 1.05;
  across += .15 * smoothstep(8.,45.,depth) * sin(across*.31+depth*.1-uWindTime*.27);
  int col = int(floor(across));
  float seed = matrixHash(col), speed = mix(1.7, 3.6, matrixHash(col + 43));
  float row = depth / 1.35 - uWindTime * speed + seed * 59.0;
  float channel = vnoise(vec2(across*.21, depth*.043));
  float wet = 1.0 - smoothstep(5.0 + channel * 6.0, 28.0 + channel * 13.0, depth);
  float end = 73.0 + 75.0 * matrixHash(col + 19);
  float reach = 1.0 - smoothstep(28.0, end, depth);
  float phase = mod(row, 18.0 + floor(seed * 14.0));
  float train = smoothstep(1.0, 6.0, phase) * (1.0 - smoothstep(17.0, 19.5, phase));
  float tip = smoothstep(13.0, 18.0, phase);
  vec2 grid = vec2(fract(across) * 6.0, fract(row) * 8.0);
  int glyph = int(8.0 * matrixHash(col * 73 + int(floor(row)) * 151));
  // Filter across neighbouring ink pixels before the glyph becomes subpixel.
  // Keep the empty row between letters even when looking straight down the sheet.
  vec2 footprint = max(fwidth(vec2(across, depth / 1.35))*vec2(6.,8.),vec2(.04));
  vec2 cell = floor(grid-.5), blend = clamp((fract(grid-.5)-.5)/min(footprint,vec2(1.0))+.5,0.,1.);
  ivec2 at = ivec2(glyph*6,0) + ivec2(0,6- int(cell.y));
  int x0=clamp(int(cell.x),0,5),x1=clamp(int(cell.x)+1,0,5);
  float upper = mix(texelFetch(uMatrixGlyphTex,ivec2(at.x+x0,clamp(at.y,0,6)),0).r,
                    texelFetch(uMatrixGlyphTex,ivec2(at.x+x1,clamp(at.y,0,6)),0).r,blend.x);
  float lower = mix(texelFetch(uMatrixGlyphTex,ivec2(at.x+x0,clamp(at.y-1,0,6)),0).r,
                    texelFetch(uMatrixGlyphTex,ivec2(at.x+x1,clamp(at.y-1,0,6)),0).r,blend.x);
  float ink = mix(upper,lower,blend.y)*smoothstep(.0,.12,fract(row))*(1.0-smoothstep(.81,1.,fract(row)));
  float resolve = 1.0-smoothstep(1.6,5.0,max(footprint.x,footprint.y));
  float filament = .13*(1.0-smoothstep(.12,.46,abs(fract(across)-.5)));
  ink = mix(filament,ink,resolve);
  float code = ink * train * reach * smoothstep(5.0, 24.0, depth);
  vec3 glyphColor = mix(vec3(.15,.53,.65),vec3(.48,.88,.91),tip);
  float sheet = wet * (.85 + .11 * channel);
  alpha = sheet + (1.0-sheet)*code;
  if (alpha < .004) discard;
  vec3 water=vec3(0.0);
  bright=vec3(0.0);
  if(sheet>.001) water=waterShade(lit,n,bright);
  bright = (bright * sheet + glyphColor * code * .15) / max(alpha,.01);
  return (water * sheet + glyphColor * code * (1.0-sheet)) / alpha;
}
${BL.dsbWater.shader}
// The pool uses the waterfall's luminous blue blocks and small square foam flecks.
// World-space cells continue across the lake/stream join; wave geometry still changes their lighting.
vec3 lakeShade(vec3 lit, out vec3 bright, out float alpha) {
  if (uLakeBasin.x > 0.0) {
    vec3 n = normalize(vNormal), eye = normalize(viewTowardEye(vWorld));
    vec3 lamp = normalize(vec3(-0.46, 0.95, 0.64));
    float light = dot(n, lamp);
    float glint = pow(max(0.0, dot(n, normalize(lamp + eye))), 30.0);
    float grazing = pow(1.0 - abs(dot(n, eye)), 2.0);
    vec3 col = vColor.rgb * (0.52 + 0.52*max(0.0,light)) + vec3(1.0,0.84,0.58)*(0.62*glint + 0.16*grazing);
    bright = vec3(0.24,0.17,0.09)*glint;
    float opening = 1.0 - smoothstep(0.0,max(uLakeClear.z,0.001),distance(vWorld.xz,uLakeClear.xy));
    alpha = uGlass - uLakeClear.w*opening;
    return col;
  }
  vec2 coord = uLakeFlowEnabled > 0.5 ? vec2(dot(uLakeFlowU, vec4(vWorld, 1.0)), dot(uLakeFlowV, vec4(vWorld, 1.0))) : vWorld.xz;
  if (uLakeFlowEnabled > 1.5) {
    vec2 delta = vWorld.xz - uLakeFlowU.xy;
    coord = vec2(length(delta), mod(atan(delta.x, delta.y) - uLakeFlowU.z + 6.28318530718, 6.28318530718) * uLakeFlowU.w);
  }
  vec2 flow = coord + vec2(0.12 * sin(coord.y * 0.35 + uWindTime * 0.4) - uWindTime * 0.08, -uWindTime * 0.3);
  ivec2 cell = ivec2(floor(flow / vec2(0.25, 0.75)));
  uint h = uint(cell.x) * 73856093u ^ uint(cell.y) * 19349663u;
  h = (h ^ (h >> 13)) * 1274126177u;
  uint band = h % 3u;
  vec3 color = band == 0u ? vec3(45.0, 125.0, 255.0) : band == 1u ? vec3(74.0, 166.0, 255.0) : vec3(124.0, 200.0, 255.0);
  bool foam = h % 13u == 0u && fract(flow.y / 0.75) < 0.33333333;
  if (foam) color = vec3(226.0, 245.0, 255.0);
  vec3 n = normalize(vNormal);
  if (n.y < 0.0) n = -n;
  float shade = 0.88 + 0.22 * max(dot(n, normalize(vec3(-0.4, 1.0, 0.3))), 0.0);
  float pulse = 0.96 + 0.08 * sin(coord.y * 1.04719755 - uWindTime * 3.14159265);
  float grain = 0.94 + 0.06 * sin(flow.x * 43.0) * sin(flow.y * 31.0);
  float sheen = pow(max(0.0, 0.5 + 0.5 * sin(flow.x * 6.0 + sin(flow.y * 4.0))), 12.0);
  vec3 col = color / 255.0 * shade * pulse * grain * max(0.35, vParams.x) * 1.08 + vec3(0.1, 0.16, 0.18) * sheen;
  bright = vec3(0.0);
  if (uLakeCharge.z > 0.5 && uLakeCharge.y > 0.0) {
    float distanceAlong = uLakeCharge.z < 1.5 ? distance(vWorld.xz, uLakeChargeCenter) : abs(coord.y);
    if (uLakeCharge.z > 2.5) distanceAlong = min(distanceAlong, max(0.0, uLakeCharge.w - distanceAlong));
    float lit = 1.0 - smoothstep(uLakeCharge.x - 0.45, uLakeCharge.x + 0.15, distanceAlong);
    float leading = 1.0 - smoothstep(0.0, 0.9, abs(distanceAlong - uLakeCharge.x));
    float charge = uLakeCharge.y * (lit * 0.7 + leading * 0.3);
    col += vec3(0.48, 0.76, 1.0) * charge * 0.65;
    bright += vec3(0.46, 0.72, 1.0) * charge * 0.8;
  }
  float grazing = 1.0 - abs(dot(n, normalize(viewTowardEye(vWorld))));
  alpha = min(0.95, uGlass + (foam ? 0.12 : 0.0) + grazing * grazing * 0.06);
  bright += col * (foam ? 0.25 : 0.12);
  return col;
}
// Lava: a dark crust drifting over a hot flow, its cracks glowing into the bloom.
// Roads (flagged five times over): painted dirt, soft sun-bleached patches at two scales and a scatter of
// darker and lighter cartoon pebble specks on a 9 cm lattice, all in world space so tiles never show a seam.
float roadDetail() {
  vec2 p = vWorld.xz;
  float bleach = vnoise(p * 0.35) * 0.6 + vnoise(p * 1.3 + 7.1) * 0.4;
  vec2 cell = floor(p / 0.09);
  float h = hash21(cell), speck = step(0.93, h) * (hash21(cell + 3.7) < 0.5 ? -0.16 : 0.1);
  vec2 f = fract(p / 0.09) - 0.5;
  speck *= 1.0 - smoothstep(0.22, 0.34, length(f));
  return 0.9 + bleach * 0.2 + speck;
}
// Marching squares on the road grid: each tile corner takes the share of road among the four tiles meeting there
// (from the eight-neighbour mask in the first instance parameter, stored as 1 + mask); the tile keeps what lies
// inside the bilinear half line, so staircases read as straight diagonals and curves. True for the cut part.
bool roadCut() {
  float nl = dot(vLocalNormal, vLocalNormal);
  if (nl <= 20.0 || nl >= 30.0) return false;
  int mask = int(vParams.x + 0.5) - 1;
  float ex = float(mask & 1) , wx = float((mask >> 1) & 1), nz = float((mask >> 2) & 1), sz = float((mask >> 3) & 1);
  float ne = float((mask >> 4) & 1), nw = float((mask >> 5) & 1), se = float((mask >> 6) & 1), sw = float((mask >> 7) & 1);
  vec2 u = clamp(vLocal.xz / 0.125 + 0.5, 0.0, 1.0);
  float c00 = (1.0 + wx + sz + sw) * 0.25, c10 = (1.0 + ex + sz + se) * 0.25, c01 = (1.0 + wx + nz + nw) * 0.25, c11 = (1.0 + ex + nz + ne) * 0.25;
  return mix(mix(c00, c10, u.x), mix(c01, c11, u.x), u.y) < 0.5;
}
vec3 lavaShade(out vec3 bright) {
  vec2 q = vWorld.xz * 0.35 + vec2(uWindTime * 0.05, uWindTime * 0.02);
  float n = vnoise(q) * 0.65 + vnoise(q * 2.7 - uWindTime * 0.08) * 0.35;
  float crack = 1.0 - smoothstep(0.03, 0.12, abs(n - 0.5));
  float pulse = 0.85 + 0.15 * sin(uWindTime * 2.0 + n * 12.0);
  vec3 hot = vec3(1.0, 0.42, 0.06) * pulse, crust = mix(vec3(0.16, 0.05, 0.03), vec3(0.45, 0.12, 0.03), n);
  vec3 col = mix(crust, hot * 1.4, max(crack, smoothstep(0.62, 0.78, n) * 0.6));
  bright = hot * max(crack, smoothstep(0.62, 0.78, n) * 0.5) * 0.9;
  return col;
}
vec3 matrixGlyphColor(vec3 base, float glow, float tip, float sideMix, float sideShade) {
  float emission = mix(0.78, 1.15, glow);
  vec3 front = base * emission;
  vec3 side = base * emission * sideShade;
  return mix(mix(front, side, sideMix), vec3(0.84, 1.0, 0.89), tip * 0.88);
}
float matrixTravel(vec2 point, float caveIndex) {
  if (caveIndex < 0.5) return length(point - uMatrixOrigin.xz);
  vec4 cave = uMatrixCaves[int(caveIndex) - 1];
  float depth = max(0.0, cave.z - dot(point, cave.xy));
  return length(point + cave.xy * depth - uMatrixOrigin.xz) + depth;
}
float matrixPermanentAt(vec3 point, float caveIndex) {
  if (uMatrixPermanentCave < 0.5 || abs(caveIndex - uMatrixPermanentCave) > 0.5) return 0.0;
  float depth = -dot(uMatrixPermanentPlane, vec4(point, 1.0));
  vec4 cave = uMatrixCaves[int(uMatrixPermanentCave) - 1], bounds = uMatrixCaveBounds[int(uMatrixPermanentCave) - 1];
  float across = dot(point.xz - bounds.xz, vec2(cave.y, -cave.x)), height = point.y - bounds.y;
  // The first half metre is the actual stone frame's opening. Its exterior
  // jambs and lintel never inherit the wider carved tunnel's material.
  // Rotated voxel carving expands each nominal box by half a voxel, and
  // its boundary faces reach another half voxel beyond the cell centres.
  vec4 aperture = uMatrixPermanentAperture;
  float voxelReach = aperture.w > 0.0 ? aperture.w : 0.5 * (abs(cave.x) + abs(cave.y));
  bool room = depth > aperture.z + 2.5 - voxelReach, throat = depth <= aperture.z;
  float halfWidth = throat ? aperture.x : aperture.x + (room ? 0.5 : 0.0) + voxelReach;
  float ceiling = aperture.y + (room && !throat ? 1.0 : 0.0);
  return depth >= -0.000001 && depth <= bounds.w + voxelReach && abs(across) <= halfWidth + 0.000001 && height >= -0.000001 && height <= ceiling + 0.000001 ? 1.0 : 0.0;
}
// Every cut a fragment takes, also the whole of the depth pre-pass's shader, so both passes keep the same pixels.
bool clipped() {
  if (uCanvasSurface > 0.5 && uCanvasCurve.x >= 0.0 && canvasColor().a <= (uCanvasAtlas > 0.5 ? 0.5 : 0.0)) return true;
  vWorld = uProjective > 0.5 ? vWorldH.xyz / vWorldH.w : vWorldH.xyz;
  if (vWorld.y < uClipMinY || dot(uObjectClip, vec4(vWorld, 1.0)) > 0.0 || abs(dot(uObjectSlab.xyz, vWorld) + uObjectSlab.w) > 1.0 || abs(dot(uObjectSlab2.xyz, vWorld) + uObjectSlab2.w) > 1.0 || cutaway(vWorld, vSmokeOpacity)) return true;
  if (uLakeOcclude.w > 0.0 && uEye.y > uLakeOcclude.y && vWorld.y < uLakeOcclude.y) {
    vec3 towardEye = viewTowardEye(vWorld);
    if (towardEye.y > 0.0) {
      vec2 crossing = vWorld.xz + towardEye.xz * ((uLakeOcclude.y - vWorld.y) / towardEye.y);
      if (distance(crossing, uLakeOcclude.xz) < uLakeOcclude.w) return true;
    }
  }
  if (vParams.z > 5.5) return portalDistance(vPortalUV, step(6.5, vParams.z)) > vParams.w;
  return roadCut();
}
void main() {
  if (clipped()) discard;
#ifndef PLAIN
  if (vParams.z > 5.5) {
    vec2 p = vPortalUV;
    float rectangular = step(6.5, vParams.z);
    float time = vParams.x, surge = vParams.y, radius = portalDistance(p, rectangular);
    float height = portalHeight(p, time, surge, rectangular);
    vec2 gradient = vec2(portalHeight(p + vec2(0.003, 0.0), time, surge, rectangular) - height,
      portalHeight(p + vec2(0.0, 0.003), time, surge, rectangular) - height) / (0.003 * vPortalView.w);
    vec3 normal = normalize(vec3(-gradient.x, 1.0, -gradient.y));
    vec3 eye = normalize(vPortalView.xyz);
    if (eye.y < 0.0) normal = -normal;
    float fresnel = pow(1.0 - abs(dot(normal, eye)), 3.0);
    // Interfering wave fronts and drifting caustic strands give the membrane
    // depth; narrow crests carry the pulses instead of painted solid rings.
    vec2 warp = p + 0.045 * vec2(sin(p.y * 9.0 + time), cos(p.x * 11.0 - time));
    float interference = sin(length(warp - vec2(0.22, -0.17)) * 32.0 - time * 4.0)
      + sin(length(warp + vec2(0.31, -0.24)) * 25.0 - time * 3.0);
    float caustic = pow(0.5 + 0.5 * sin(warp.x * 21.0 + sin(warp.y * 17.0 + time * 2.0) + time), 10.0);
    caustic *= 0.4 + 0.6 * pow(0.5 + 0.5 * cos(warp.y * 23.0 - warp.x * 9.0 - time), 3.0);
    float pulse = pow(0.5 + 0.5 * sin(radius * 20.0 - time * 2.0), 12.0);
    float crest = smoothstep(0.8, 1.9, interference);
    float rim = smoothstep(0.88, 1.0, radius);
    float glint = pow(max(0.0, dot(reflect(-normalize(vec3(-0.4, 1.0, 0.6)), normal), eye)), 40.0);
    vec3 liquid = mix(vec3(0.015, 0.055, 0.16), vec3(0.035, 0.32, 0.53), 0.48 + 0.22 * interference);
    liquid += vec3(0.13, 0.58, 0.72) * (crest * 0.36 + caustic * 0.62 + pulse * 0.18);
    liquid += vec3(0.42, 0.83, 0.95) * (glint * 0.65 + fresnel * 0.28 + rim * (0.25 + 0.1 * sin(time * 2.0)));
    liquid *= 1.0 + surge * 0.4;
    float fog = smoothstep(uFogRange.x, uFogRange.y, distance(vWorld, uEye));
    oColor = vec4(mix(liquid, uFog, fog), 1.0);
    oBright = vec4(liquid * (0.2 + crest * 0.35 + caustic * 0.4 + rim * 0.2) * (1.0 - fog), 1.0);
    return;
  }
#endif
  vec3 n = normalize(vNormal);
  vec3 base = vColor.rgb;
  float canvasAlpha = 1.0;
  if (uCanvasSurface > 0.5) {
    // Spherical lunar reflectance. Crater floors and rims share the same fixed sunlight as the rest of the globe.
    if (uCanvasCurve.x == -1.0) {
      vec3 local = normalize(vLocal);
      vec2 uv = vec2(0.5 + atan(local.x, local.z) / 6.2831853, 0.5 - asin(clamp(local.y, -1.0, 1.0)) / 3.1415927);
      vec3 material = texture(uCanvasImage, uv).rgb;
      float albedo = dot(material, vec3(0.299,0.587,0.114));
      // The JPEG chroma channels carry the gradient of depth below the uncut sphere.
      // East and north turn with the terrain, while sunlight stays fixed over the hall.
      vec2 slope = (vec2(material.b - albedo, material.r - albedo) / vec2(1.772,1.402)) * (255.0 / 48.0);
      vec3 east = dFdx(vWorld) * dFdy(local.y) - dFdy(vWorld) * dFdx(local.y);
      east *= inversesqrt(max(dot(east,east),1.e-18));
      vec3 relief = normalize(n + slope.x * east + slope.y * cross(n,east));
      vec3 sun = vec3(-0.73,0.51,0.454);
      float daylight = 0.17 + 0.83 * smoothstep(-0.035,0.08,dot(n,sun)) * sqrt(max(0.0,dot(relief,sun)));
      oColor = vec4(albedo * daylight * vec3(0.96,0.97,1.0), 1.0);
      oBright = vec4(0.0,0.0,0.0,1.0);
      return;
    }
    vec4 pigment = canvasColor();
    base *= pigment.rgb;
    if (uCanvasSurface > 1.5) canvasAlpha = pigment.a;
    // The optical path through a flame vanishes at the tangent to its shell.
    if (uCanvasSurface > 2.5) canvasAlpha *= smoothstep(0.05, 0.93, abs(dot(n, normalize(viewTowardEye(vWorld)))));
  }
  // Mode 5 keeps its own palette in the Matrix; clouds are mode 4.
  float nativeMode = step(4.5, vParams.z);
  float cloud = step(3.5, vParams.z) * (1.0 - nativeMode);
#ifdef PLAIN
  // No Matrix this frame and no special faces in the mesh: the plain variant compiles all of it away.
  float fog = smoothstep(uFogRange.x, uFogRange.y, distance(vWorld, uEye)) * (1.0 - uFogPierce);
  const float front = 0.0;
  const vec3 matrixColorResult = vec3(0.0), matrixBrightResult = vec3(0.0);
#else
  float wholeLiving = step(1.5, vParams.z) * (1.0 - step(2.5, vParams.z));
  float emissiveLiving = step(2.5, vParams.z) * (1.0 - cloud) * (1.0 - nativeMode) * step(0.001, vColor.a);
  float living = max(wholeLiving, emissiveLiving);
  float caveIndex = max(vMatrixCave, uMatrixCave);
  float flow = uMatrixParams.x > 0.0 ? matrixTravel(vWorld.xz, caveIndex) : 0.0;
  if (cloud > 0.0) flow = min(flow, 36.0);
  // Moving occupants have no static face ownership. Terrain also fills its
  // voxel-labelled entrance gaps, bounded to the one permanent cave.
  bool permanentFallback = vMatrixPermanentFallback > 0.0 && uMatrixPermanentCave > 0.0;
  if ((uMatrixParams.x > 0.0 || uMatrixPermanentCave > 0.0) && (living > 0.0 || permanentFallback) && caveIndex < 0.5 && length(vWorld.xz - uMatrixOrigin.xz) > uMatrixCaveNear) {
    for (int i = 0; i < 8; i++) {
      if (living < 0.5 && abs(float(i + 1) - uMatrixPermanentCave) > 0.5) continue;
      vec4 cave = uMatrixCaves[i], bounds = uMatrixCaveBounds[i];
      float depth = cave.z - dot(vWorld.xz, cave.xy);
      float across = dot(vWorld.xz - bounds.xz, vec2(cave.y, -cave.x));
      float height = vWorld.y - bounds.y;
      bool room = depth > 3.0;
      bool permanentDepth = abs(float(i + 1) - uMatrixPermanentCave) < 0.5 && dot(uMatrixPermanentPlane.xyz, uMatrixPermanentPlane.xyz) > 0.0 && dot(uMatrixPermanentPlane, vec4(vWorld, 1.0)) <= 0.0;
      if ((depth >= 0.0 || permanentDepth) && depth <= bounds.w && abs(across) <= (room ? 3.35 : 2.7) && height >= 0.0 && height <= (room ? 4.15 : 3.15)) {
        caveIndex = float(i + 1);
        flow = matrixTravel(vWorld.xz, caveIndex);
        break;
      }
    }
  }
  if (living > 0.0 && caveIndex < 0.5) flow = min(flow, 36.0);
  float localSurface = max(vMatrixSurface, step(1.5, uMatrixGlyph));
  float permanent = matrixPermanentAt(vWorld, caveIndex);
  // A contact pixel may straddle the glass: its centre can be behind the
  // plane while uncovered MSAA samples still see the ordinary front floor.
  // Certify the whole static pixel footprint without moving the world plane.
  float permanentDepth = -dot(uMatrixPermanentPlane, vec4(vWorld, 1.0));
  float permanentFootprint = 0.5 * (abs(dFdx(permanentDepth)) + abs(dFdy(permanentDepth)));
  if (living < 0.5 && uMatrixGlyph < 0.5 && permanentDepth < permanentFootprint + 0.000001) permanent = 0.0;
  float front = max(permanent, mix(1.0, uMatrixLivingGlobal, living) * uMatrixParams.x * (1.0 - smoothstep(uMatrixParams.y - 1.5, uMatrixParams.y, flow))) * (1.0 - nativeMode);
  if (uMatrixGlyph > 2.5) {
    if (front <= 0.0) discard;
    float fog = smoothstep(uFogRange.x, uFogRange.y, distance(vWorld, uEye));
    oColor = vec4(uFog * fog, front);
    oBright = vec4(0.0, 0.0, 0.0, front);
    return;
  }
  float ndl = max(max(dot(n, uLightDir), 0.0), uDiffuseFloor);
  float localGlyph = step(0.5, uMatrixGlyph) * (1.0 - step(1.5, uMatrixGlyph));
  if (localGlyph > 0.0) {
    float reveal = (caveIndex > 0.0 ? front : 1.0) * uMatrixGlyphOpacity;
    if (reveal <= 0.0) discard;
    float glow = clamp(vColor.a * vParams.x, 0.0, 1.0);
    float tip = clamp(vParams.z, 0.0, 1.0);
    float sideMix = 1.0 - smoothstep(0.45, 0.9, abs(dot(n, normalize(vInstanceFacing))));
    vec3 viewDir = normalize(viewTowardEye(vWorld));
    float sideShade = 0.7 + max(dot(n, uLightDir), 0.0) * 0.22 + max(dot(n, viewDir), 0.0) * 0.08;
    vec3 matrixGreen = matrixGlyphColor(base, glow, tip, sideMix, sideShade);
    float matrixFog = smoothstep(uFogRange.x, uFogRange.y, distance(vWorld, uEye));
    oColor = vec4(mix(matrixGreen, uFog, matrixFog), reveal);
    oBright = vec4(matrixGreen * (glow * 0.9 + tip * 0.85) * (1.0 - matrixFog), reveal);
    return;
  }
  float fog = smoothstep(uFogRange.x, uFogRange.y, distance(vWorld, uEye)) * (1.0 - uFogPierce);
  vec3 matrixColorResult = vec3(0.0);
  vec3 matrixBrightResult = vec3(0.0);
  if (front > 0.0) {
    vec3 matrixGreen;
    float matrixBloom;
    vec3 matrixColor;
    float matrixCoverage = 1.0;
    vec3 matrixSide = vec3(0.0);
    float matrixSideWeight = 0.0;
    if (living > 0.0) {
      matrixGreen = vec3(0.72, 1.0, 0.8) * (0.72 + ndl * 0.28);
      matrixColor = matrixGreen;
      matrixBloom = 0.72;
    } else if (localSurface > 0.0) {
      matrixGreen = matrixColor = vec3(0.0);
      matrixBloom = 0.0;
    } else {
      float glow, tip, palette, sideMix, sideShade;
      float glyph = matrixGlyphAt(n, flow, glow, tip, palette, sideMix, sideShade);
      vec3 glyphBase = mix(vec3(24.0, 220.0, 74.0), vec3(70.0, 255.0, 112.0), palette) / 255.0;
      matrixGreen = matrixGlyphColor(glyphBase, glow, tip, 0.0, sideShade);
      matrixSide = matrixGlyphColor(glyphBase, glow, tip, 1.0, sideShade);
      matrixSideWeight = sideMix;
      matrixColor = matrixGreen;
      matrixCoverage = glyph;
      matrixBloom = glow * 0.9 + tip * 0.85;
    }
    vec3 frontColor = clamp(mix(matrixColor, uFog, fog), 0.0, 1.0);
    vec3 sideColor = clamp(mix(matrixSide, uFog, fog), 0.0, 1.0);
    vec3 frontBright = clamp(matrixGreen * matrixBloom * (1.0 - fog), 0.0, 1.0);
    vec3 sideBright = clamp(matrixSide * matrixBloom * (1.0 - fog), 0.0, 1.0);
    matrixColorResult = mix(uFog * fog, mix(frontColor, sideColor, matrixSideWeight), matrixCoverage);
    matrixBrightResult = mix(frontBright, sideBright, matrixSideWeight) * matrixCoverage;
    if (front >= 1.0) {
      oColor = vec4(matrixColorResult, 1.0);
      oBright = vec4(matrixBrightResult, 1.0);
      return;
    }
  }
#endif
  float ember = clamp(-vParams.x, 0.0, 1.0);
  float detail = 0.72 + dot(base, vec3(0.2126, 0.7152, 0.0722)) * 0.28;
  vec3 heat = vec3(1.0, 0.12 + ember * 0.85, 0.01 + ember * ember * ember * 0.74) * detail;
  base = mix(base, heat, ember * 0.9);
  float emissive = max(clamp(vColor.a * max(0.0, vParams.x), 0.0, 1.0), ember * 0.9);
  if (uFrostZ.y > 0.0 && vWorld.z < uFrostZ.x) {
    frostSurface(base, emissive, clamp((uFrostZ.x-vWorld.z)*uFrostZ.y,0.0,1.0));
  }
  base *= mix(voxelDetail(), 1.0, max(emissive, cloud));
  if (dot(vLocalNormal, vLocalNormal) > 20.0 && dot(vLocalNormal, vLocalNormal) < 30.0) base *= roadDetail();
  // A face that is all its own light shows none of the scene's (its lit colour is mixed away below), so it does not pay for
  // the shadow's taps and the lamps: a hologram is such faces in dozens of layers of glass.
  vec3 lightFactor = vec3(0.0);
  if (emissive < 1.0) lightFactor = lightFactorAt(n);
  // Clouds are lit like cartoon cumulus: sky fill everywhere, the sun on every face that sees it, no hard shade.
  if (cloud > 0.5) lightFactor = uSky * 0.85 + uSun * uDirectStrength * (0.4 + 0.45 * max(dot(n, uLightDir), 0.0)) + vec3(0.18) * uDirectStrength;
  // Sky rim: a grazing view picks up the sky's fill, which lifts silhouettes off the ground behind them.
  float rim = pow(1.0 - clamp(dot(n, normalize(uEye - vWorld)), 0.0, 1.0), 3.0) * clamp(n.y * 0.5 + 0.6, 0.0, 1.0);
  lightFactor += uSky * rim * 0.22 + uSun * uDirectStrength * rim * 0.1;
  for (int i = 0; i < 8; i++) {
    if (i >= uRelitCount) break;
    vec4 b = uRelitA[i];
    vec2 d = vWorld.xz - b.xy;
    if (dot(d, d) < b.z * b.z && vWorld.y > b.w && vWorld.y < uRelitTop[i]) { lightFactor *= uRelit; break; }
  }
  vec3 lit = base * lightFactor;
  vec3 col = mix(lit, base * 1.15, emissive);
  col = mix(col, vec3(1.0, 0.86, 0.45), vParams.y * 0.4);
  float tip = clamp(vParams.z, 0.0, 1.0) * (1.0 - step(1.5, vParams.z));
  col = mix(col, vec3(0.84, 1.0, 0.89), tip * 0.88);
  vec3 surfaceBright = vec3(0.0);
  float nl = dot(vLocalNormal, vLocalNormal);
  float lakeAlpha = 1.0, fallAlpha = 1.0;
#ifdef PLAIN
  const bool lake = false;
#else
  bool lake = nl > 30.0 && nl < 42.0;
  if (nl > 58.0 && nl < 70.0) col = moonlitWater(surfaceBright);
  else if (nl > 55.0 && nl < 58.0) col = codefall(col, n, surfaceBright, fallAlpha);
  else if (nl > 45.0 && nl < 55.0) col = dsbWaterShade(surfaceBright);
  else if (lake) col = lakeShade(col, surfaceBright, lakeAlpha);
  else if (nl > 12.0 && nl < 20.0) col = lavaShade(surfaceBright);
  else if (nl > 6.0 && nl < 12.0) col = waterShade(col, n, surfaceBright);
#endif
  if (uChrome != 0.0) {
    vec3 eye = normalize(viewTowardEye(vWorld));
    vec3 reflected = reflect(-eye, n);
    float ceiling = smoothstep(0.06, 0.38, reflected.y);
    float floor = 1.0 - smoothstep(-0.55, -0.12, reflected.y);
    vec3 metal = mix(vec3(0.025, 0.032, 0.04), vec3(0.94, 0.97, 1.0), ceiling);
    metal = mix(metal, vec3(0.46, 0.49, 0.51), floor);
    float edge = pow(1.0 - abs(dot(n, eye)), 5.0);
    float glint = pow(max(dot(reflected, normalize(vec3(-0.45, 0.8, 0.25))), 0.0), 96.0);
    // Cast metals reflect the room in their own hue. Chrome retains its silver finish.
    if (uChrome < 0.0) {
      float strip = (1.0 - smoothstep(0.0, 0.035, abs(reflected.y - 0.32 - 0.12 * reflected.x)));
      metal = base * (0.23 + 0.96 * metal.r + 0.34 * strip);
    }
    col = mix(col, metal * (0.8 + 0.2 * edge) + vec3(glint * 0.45), abs(uChrome));
  }
  // Pale pigments fluoresce independently of the dim violet illumination. Keep their
  // hue, with a green fluorescence for whites; dark materials and transparent glass stay dark.
  if (uBlacklight.w > 0.0 && uGlass >= 1.0 && uGlassOpacity <= 0.0) {
    float pale = smoothstep(0.55, 0.94, min(base.r, min(base.g, base.b)));
    float bright = smoothstep(0.55, 0.9, dot(base, vec3(0.2126, 0.7152, 0.0722)));
    float response = max(pale, bright * 0.35);
    col *= mix(0.3 + response * 0.7, 1.0, emissive);
    vec3 fluorescence = mix(base, vec3(0.16, 1.0, 0.4), pale * 0.95)
      * response * uBlacklight.w * (1.0 - emissive);
    col += fluorescence;
    surfaceBright += fluorescence * 0.65;
  }
  vec3 normalColor = clamp(mix(col, uFog, fog), 0.0, 1.0);
  vec3 normalBright = clamp((col * (emissive * 0.9 + vParams.y * 0.5 + tip * 0.85) + surfaceBright) * (1.0 - fog), 0.0, 1.0);
  float glassAlpha = uGlass < 1.0 ? clamp(uGlass + pow(1.0 - abs(dot(n, normalize(uEye - vWorld))), 2.0) * 0.55, 0.0, 1.0) : 1.0;
  if (lake) glassAlpha = lakeAlpha;
  // Dust scatters faint light without a glass rim; its intensity fades toward the far end.
  if (uLightBeam.x > 0.0) {
    float fade = clamp(1.0 - vLocal.x / uLightBeam.x, 0.0, 1.0);
    glassAlpha = uGlass * fade * fade;
    if (uLightBeam.y > 0.0) {
      // Through a round shaft the scattering path is longest on its axis and
      // approaches zero at its silhouette. Both passes contribute half the depth.
      float chord = abs(dot(n, normalize(viewTowardEye(vWorld))));
      glassAlpha = 1.0 - exp(-3.0 * uGlass * fade * chord);
    }
  }
  if (uGlassOpacity > 0.0) {
    vec3 view = normalize(viewTowardEye(vWorld));
    float grazing = pow(1.0 - abs(dot(n, view)), 3.0) * uGlassGrazing;
    float glint = pow(max(dot(reflect(-uLightDir, n), view), 0.0), 36.0);
    normalColor = mix(normalColor, vec3(0.88, 1.0, 0.98), grazing * 0.7 + glint * 0.35);
    glassAlpha = mix(uGlassOpacity, 0.72, grazing) + glint * 0.12;
  }
  if (uBlacklight.w > 0.0) {
    // Fade around the Ooga, never the orbit camera; dim bloom as well as the surface.
    float visibility = 1.0 - 0.3 * smoothstep(4.0, 14.0, distance(vWorld, uBlacklight.xyz));
    normalColor = mix(uFog, normalColor, visibility);
    normalBright *= visibility;
  }
  glassAlpha *= fallAlpha * canvasAlpha;
  oColor = vec4(mix(normalColor, matrixColorResult, front), glassAlpha);
  oBright = vec4(mix(normalBright, matrixBrightResult, front), glassAlpha);
}`;
  const SHADOW_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
${RIG_GLSL}
uniform mat4 uLightViewProj;
out vec3 vWorld;
void main() {
  vec4 world = rigMatrix(mat4(aM0, aM1, aM2, aM3)) * vec4(aPos, 1.0);
  vWorld = world.xyz;
  gl_Position = uLightViewProj * world;
}`;
const SHADOW_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform float uClipMinY;
uniform vec4 uObjectClip;
void main() {
  // Bird's-eye cuts belong to the camera, not the sun. Keep the original
  // ceiling silhouettes in the shadow map while their colour geometry is
  // scanned or faded away.
  if (vWorld.y < uClipMinY || dot(uObjectClip, vec4(vWorld, 1.0)) > 0.0) discard;
}`;
  // Derived shaders assert every rewrite matched: a source drift must fail at init with the
  // failed pattern named, never render a silently under-derived shader.
  const derive = (source, ...rewrites) => {
    for (const [pattern, replacement] of rewrites) {
      const matched = pattern instanceof RegExp ? new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g").test(source) : source.includes(pattern);
      if (!matched) throw new Error(`Shader derivation never matched ${pattern}`);
      source = source.replace(pattern, replacement);
    }
    return source;
  };
  const ORDINARY_MESH_VS = derive(MESH_VS, [RIG_GLSL, ""],
    ["uniform vec4 uVoxel;\nflat out vec4 vVoxel;\n", ""],
    ["rigMatrix(mat4(aM0, aM1, aM2, aM3))", "mat4(aM0, aM1, aM2, aM3)"],
    ["  vec4 params = uRigCount > 0 ? uRigParams[int(aJoint)] : aParams;\n", ""],
    ["  vVoxel = uRigCount > 0 ? uRigVoxels[int(aJoint)] : uVoxel;\n", ""],
    ["uRigCount > 0 ? normalize(uRigMatrices[int(aJoint)][2].xyz) : normalize(aM2.xyz)", "normalize(aM2.xyz)"],
    [/\bparams\b/g, "aParams"],
    ["layout(location=7) in vec4 aParams;\n\n", "layout(location=7) in vec4 aParams;\n"]);
  const ORDINARY_MESH_FS = derive(MESH_FS, ["flat in vec4 vVoxel;", "uniform vec4 uVoxel;"], [/\bvVoxel\b/g, "uVoxel"]);
  // The camera's depth pre-pass: the mesh shader's cuts and nothing else, the rest compiled away.
  const DEPTH_MESH_FS = ORDINARY_MESH_FS.slice(0, ORDINARY_MESH_FS.indexOf("void main() {")) + "void main() {\n  if (clipped()) discard;\n}";
  const MESH_UNIFORMS = ["uRigCount", "uRigPass", "uRigMatrices", "uRigParams", "uRigVoxels", "uRigVisibility", "uViewProj", "uLightViewProj", "uEye", "uViewDirection", "uLightDir", "uSky", "uGround", "uSun", "uDirectStrength", "uAmbientFloor", "uRelit", "uRelitCount", "uRelitA", "uRelitTop", "uDiffuseFloor", "uShadowStrength", "uShadowFloor", "uShadowBias", "uShadow", "uShadowTexel", "uLights", "uLightCount", "uSpotLight", "uFog", "uFogRange", "uFogPierce", "uBlacklight", "uMatrixParams", "uMatrixOrigin", "uMatrixGlyph", "uMatrixCave", "uMatrixCaves", "uMatrixCaveBounds", "uMatrixCaveNear", "uMatrixPermanentCave", "uMatrixPermanentPlane", "uMatrixPermanentAperture", "uMatrixLivingGlobal", "uMatrixGlyphTex", "uMatrixSamples", "uClipMinY", "uClipMaxY", "uObjectClip", "uObjectSlab", "uObjectSlab2", "uProjective", "uMatrixGlyphOpacity", "uGlassOpacity", "uGlassGrazing", "uChrome", "uFrostZ", "uVoxel", "uWindTime", "uSway", "uSwing", "uGlass", "uLightBeam", "uLakeWaveCount", "uLakeWaves", "uLakeSurface", "uLakeBasin", "uLakeSuction", "uLakeFlowEnabled", "uLakeFlowU", "uLakeFlowV", "uLakeCharge", "uLakeChargeRise", "uLakeChargeCenter", "uLakeClear", "uLakeOcclude", "uLakeWaveEnd", "uLakeBodyShape", "uLakeBodyBend", "uDSBSurface", "uDSBDepth", "uDSBEnvironment", "uCanvasSurface", "uCanvasFeed", "uCanvasBlend", "uCanvasPrevious", "uCanvasImage", "uCanvasRect", "uCanvasCurve", "uCanvasBackground", "uCanvasScale", "uRainLayout", "uRainShifts", "uRainContact", "uCanvasAtlas", "uCanvasAtlasMin", "uCanvasAtlasMax"];
  const ORDINARY_SHADOW_VS = derive(SHADOW_VS, [RIG_GLSL, ""], ["rigMatrix(mat4(aM0, aM1, aM2, aM3))", "mat4(aM0, aM1, aM2, aM3)"],
    ["layout(location=6) in vec4 aM3;\n\n", "layout(location=6) in vec4 aM3;\n"]);
  const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aA;
layout(location=1) in vec3 aB;
layout(location=2) in vec2 aSide;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
layout(location=7) in vec4 aParams;
layout(location=8) in vec4 aColor;
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uWidth;
uniform float uClipMaxY;
out vec3 vWorld;
out vec4 vColor;
out vec4 vParams;
void main() {
  mat4 m = mat4(aM0, aM1, aM2, aM3);
  vec4 wa = m * vec4(aA, 1.0), wb = m * vec4(aB, 1.0);
  if (wa.y > uClipMaxY && wb.y > uClipMaxY) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (wa.y > uClipMaxY) wa = mix(wa, wb, (uClipMaxY - wa.y) / (wb.y - wa.y));
  if (wb.y > uClipMaxY) wb = mix(wb, wa, (uClipMaxY - wb.y) / (wa.y - wb.y));
  vec4 ca = uViewProj * wa;
  vec4 cb = uViewProj * wb;
  vColor = aColor;
  vParams = aParams;
  vColor.rgb *= 1.0 - clamp(-aParams.y, 0.0, 1.0) * 0.88;
  vParams.y = max(0.0, aParams.y);
  if (ca.w < 0.05 && cb.w < 0.05) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (ca.w < 0.05) ca = mix(ca, cb, (0.05 - ca.w) / (cb.w - ca.w));
  if (cb.w < 0.05) cb = mix(cb, ca, (0.05 - cb.w) / (ca.w - cb.w));
  vec2 hv = uViewport * 0.5;
  vec2 sa = ca.xy / ca.w * hv;
  vec2 sb = cb.xy / cb.w * hv;
  vec2 dir = sb - sa;
  float len = length(dir);
  dir = len > 0.0001 ? dir / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  vec4 c = aSide.x < 0.5 ? ca : cb;
  vWorld = mix(wa.xyz, wb.xyz, aSide.x);
  vec2 off = nrm * aSide.y * uWidth * 0.5 / hv * c.w;
  gl_Position = vec4(c.xy + off, c.z, c.w);
}`;
  const LINE_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform float uClipMaxY;
uniform vec4 uObjectClip;
${CUTAWAY_GLSL}
in vec4 vColor;
in vec4 vParams;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
void main() {
  if (dot(uObjectClip, vec4(vWorld, 1.0)) > 0.0 || cutaway(vWorld)) discard;
  float ember = clamp(-vParams.x, 0.0, 1.0);
  float detail = 0.72 + dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * 0.28;
  vec3 heat = vec3(1.0, 0.12 + ember * 0.85, 0.01 + ember * ember * ember * 0.74) * detail;
  vec3 base = mix(vColor.rgb, heat, ember * 0.9);
  float glow = max(clamp(vColor.a * max(0.0, vParams.x), 0.0, 1.0), ember * 0.9);
  vec3 col = mix(base, vec3(1.0), glow * 0.35);
  oColor = vec4(col, 1.0);
  oBright = vec4(base * glow, 1.0);
}`;
  const IMAGE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
layout(location=7) in vec4 aParams;
uniform mat4 uViewProj;
uniform vec4 uRect;
#ifdef LEADED_GLASS
layout(location=1) in vec3 aNormal;
out vec3 vGlassNormal;
out vec3 vGlassTangent;
out vec3 vGlassDown;
#endif
out vec2 vUv;
out vec3 vWorld;
flat out float vOpacity;
void main() {
  vOpacity = aParams.z < 0.0 ? -aParams.z - 1.0 : 1.0;
  vUv = (aPos.xy - uRect.xy) / uRect.zw;
  vUv.y = 1.0 - vUv.y;
  vec4 world = mat4(aM0, aM1, aM2, aM3) * vec4(aPos, 1.0);
  vWorld = world.xyz;
#ifdef LEADED_GLASS
  vec3 normal=normalize(mat3(aM0.xyz,aM1.xyz,aM2.xyz)*aNormal);
  vec3 along=aM0.xyz-normal*dot(aM0.xyz,normal);
  vGlassTangent=normalize(along);
  vGlassDown=normalize(cross(normal,vGlassTangent));
  vGlassDown*=dot(vGlassDown,aM1.xyz)>0.0?-1.0:1.0;
  vGlassNormal=normal;
#endif
  gl_Position = uViewProj * world;
}`;
  const IMAGE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec3 vWorld;
flat in float vOpacity;
uniform sampler2D uImage;
uniform bool uReady;
uniform bool uCutout;
uniform bool uSoft;
uniform bool uBlend;
uniform float uBright;
uniform float uDim;
uniform float uClipMaxY;
// The scene's distance fog over pictures, where it asks for it (pictureFog): rgb the fog's colour, a how much of it
// this picture takes (0 none); the range and the eye it is measured from.
uniform vec4 uPictureFog;
uniform vec2 uPictureFogRange;
uniform vec3 uPictureEye;
#ifdef LEADED_GLASS
in vec3 vGlassTangent;
in vec3 vGlassDown;
in vec3 vGlassNormal;
uniform sampler2D uReliefMap;
uniform vec3 uEye, uFire;
uniform float uSkyGain, uTime;
vec4 leadedGlass(vec4 pane) {
  vec4 material = texture(uReliefMap,vUv);
  vec3 eye=normalize(uEye-vWorld), n=vGlassNormal;
  n*=dot(n,eye)<0.0?-1.0:1.0;
  n=normalize(n+.48*((material.r-.502)*vGlassTangent+(material.g-.502)*vGlassDown));
  vec3 reflected=reflect(-eye,n), fire=uFire-vWorld;
  float grazing=pow(1.0-clamp(dot(n,eye),0.0,1.0),3.0);
  float sky=smoothstep(.05,.85,reflected.y);
  float glint=pow(max(dot(reflected,normalize(vec3(.57,.73,-.38))),0.0),34.0);
  float flame=pow(max(dot(reflected,normalize(fire)),0.0),12.0)
    /(1.0+.018*dot(fire,fire))*(.90+.07*sin(4.1*uTime)+.03*sin(7.3*uTime));
  float lead=material.b;
  vec3 glass=pane.rgb*(uSkyGain*(.91+.19*material.a));
  vec3 metal=vec3(.103,.105,.106)+vec3(.12*sky+.28*glint);
  glass=mix(glass,metal,lead*.84);
  glass+=vec3(.75,.84,.94)*(.19*grazing*(.28+.72*sky)+.17*glint)
        +vec3(1.0,.37,.09)*flame*.72;
  return vec4(glass,uBlend?mix(pane.a,max(.74,pane.a),grazing):pane.a);
}
#endif
#ifdef RELIEF_PICTURE
// This atlas holds a north-up orthophoto on the left and its measured surface
// heights on the right. Trace from the highest roof down towards the ground.
uniform vec2 uNadir;
uniform vec4 uRect;
// The logo is fixed at the aperture origin. Its light lands directly below it
// at the survey centre. In an oblique view these project to different pixels.
vec3 illuminateRelief(vec3 photo, vec2 uv, vec2 hit, float depth) {
  vec2 source = vec2(-uRect.x, uRect.w + uRect.y) / uRect.zw;
  vec2 ground = vec2(.5);
  vec2 sourceRadius = vec2(.80, 1.23) / uRect.zw;
  vec2 bound = max(sourceRadius, vec2(.032));
  if (any(lessThan(uv, min(source, ground) - bound)) ||
      any(greaterThan(uv, max(source, ground) + bound))) return photo;
  // Brighten the sampled surface so the roof and street detail reads through the pool.
  float pool = 1.0 - smoothstep(0.0, .032, distance(hit, ground));
  float light = .34 * pool;
  for (int i = 0; i < 16; i++) {
    float t = depth * (float(i) + .5) / 16.0;
    vec2 delta = (uv - mix(source, ground, t)) / mix(sourceRadius, vec2(.020), t);
    light += .018 * depth * (1.0 - smoothstep(0.0, 1.0, length(delta)));
  }
  return mix(photo, vec3(1.), light);
}
vec4 reliefPicture(vec2 uv) {
  vec2 travel = (uNadir - uv) * (280.0 / 12876.0);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  if (max(length(dx), length(dy)) > .012) {
    vec3 distant = textureGrad(uImage, uv * vec2(.75,1.), dx * vec2(.75,1.), dy * vec2(.75,1.)).rgb;
    return vec4(illuminateRelief(mix(distant, vec3(.59,.69,.73), .09), uv, uv, 1.0), 1.0);
  }
  float above = 1.0, below = 0.0;
  for (int i = 1; i <= 32; i++) {
    float z = 1.0 - float(i) / 32.0;
    vec2 at = clamp(uv + travel * z, .001, .999);
    float elevation = textureLod(uImage, vec2(.75 + .25 * at.x, at.y), 0.0).r;
    if (elevation >= z) { below = z; break; }
    above = z;
  }
  for (int i = 0; i < 4; i++) {
    float z = (above + below) * .5;
    vec2 at = clamp(uv + travel * z, .001, .999);
    if (textureLod(uImage, vec2(.75 + .25 * at.x, at.y), 0.0).r >= z) below = z;
    else above = z;
  }
  vec2 hit = clamp(uv + travel * below, .001, .999);
  vec2 photoScale = vec2(.75, 1.0);
  vec3 photo = textureGrad(uImage, hit * photoScale, dx * photoScale, dy * photoScale).rgb;
  photo = mix(photo, vec3(.59,.69,.73), .10 * (1.0 - below));
  return vec4(illuminateRelief(photo, uv, hit, 1.0 - below * (280.0 / 12876.0)), 1.0);
}
#endif
${CUTAWAY_GLSL}
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
void main() {
  bool inside = all(greaterThanEqual(vUv, vec2(0.0))) && all(lessThanEqual(vUv, vec2(1.0)));
  // A cut-out picture (a sprite) has a hard edge where its alpha crosses a half, or when soft covers by its alpha;
  // either way times the node's opacity, in the same ordered coverage a see-through node uses. An ordinary picture is
  // an opaque screen.
  if (uCutout && (!uReady || !inside)) discard;
#ifdef RELIEF_PICTURE
  vec4 texel = uReady ? reliefPicture(vUv) : vec4(.30, .41, .40, 1.0);
#else
  vec4 texel = uReady && inside ? texture(uImage, vUv) : vec4(0.0, 0.0, 0.0, 1.0);
#endif
#ifdef LEADED_GLASS
  texel=leadedGlass(texel);
#endif
  // A blended picture (drawn after everything opaque, depth read but not written) is truly see-through.
  float fog = uPictureFog.a > 0.0 ? uPictureFog.a * smoothstep(uPictureFogRange.x, uPictureFogRange.y, distance(vWorld, uPictureEye)) : 0.0;
  if (uBlend) {
    if (cutaway(vWorld)) discard;
    float alpha = texel.a * vOpacity;
    // A see-through picture takes the fog's colour; light added to the view is passed black for its fog, so it fades.
    oColor = vec4(mix(texel.rgb * uDim, uPictureFog.rgb, fog), alpha);
    oBright = vec4(texel.rgb * uBright * uDim * (1.0 - fog), alpha);
    return;
  }
  if (uCutout && !uSoft && texel.a < 0.5) discard;
  if (cutaway(vWorld, uCutout ? (uSoft ? texel.a : 1.0) * vOpacity : 1.0)) discard;
  oColor = vec4(mix(texel.rgb * uDim, uPictureFog.rgb, fog), 1.0);
  oBright = vec4(texel.rgb * uBright * uDim * (1.0 - fog), 1.0);
}`;
  const MIRROR_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 aM0;
layout(location=4) in vec4 aM1;
layout(location=5) in vec4 aM2;
layout(location=6) in vec4 aM3;
layout(location=7) in vec4 aParams;
layout(location=9) in vec3 aMirrorSource;
layout(location=10) in float aGlossScale;
uniform mat4 uViewProj;
uniform mat4 uReflectionViewProj;
uniform mat4 uMirrorWorld;
uniform float uShard;
uniform vec4 uGloss;
out vec4 vReflection;
out vec3 vWorld;
out vec2 vPortalUv;
out vec2 vMirrorLocal;
out vec2 vClipDepth;
flat out vec4 vReflectionX;
flat out vec4 vReflectionY;
flat out float vOpacity;
flat out float vGlossScale;
flat out vec3 vMirrorNormal;
void main() {
  mat4 model = mat4(aM0, aM1, aM2, aM3);
  vec4 world = model * vec4(aPos, 1.0);
  mat4 source = uShard > 0.5 ? uMirrorWorld : model;
  vec3 local = uShard > 0.5 ? aMirrorSource : aPos;
  vWorld = world.xyz;
  vReflection = uReflectionViewProj * source * vec4(local, 1.0);
  vReflectionX = uReflectionViewProj * vec4(source[0].xyz, 0.0);
  vReflectionY = uReflectionViewProj * vec4(source[1].xyz, 0.0);
  vMirrorLocal = local.xy;
  vPortalUv = vec2(local.x / 5.0 + 0.5, 1.0 - (local.y + 1.75) / 3.25);
  vOpacity = aParams.z < 0.0 ? -aParams.z - 1.0 : 1.0;
  vGlossScale = aGlossScale;
  vMirrorNormal = normalize(model[2].xyz);
  gl_Position = uViewProj * world;
  vClipDepth = gl_Position.zw;
  // Clip the aperture in x/y/w, preserving its physical depth for the fragment
  // shader. Clamping individual vertices to the near plane bends the pane and
  // even far-clips visible glass when a corner lies behind the eye.
  // Floor overlays need ordinary near-plane clipping and raster depth across their triangles.
  if (uShard < 0.5 && uGloss.w <= 0.0) gl_Position.z = 0.0;
}`;
  const MIRROR_FS = `#version 300 es
precision highp float;
precision highp int;
in vec4 vReflection;
in vec3 vWorld;
in vec2 vPortalUv;
in vec2 vMirrorLocal;
in vec2 vClipDepth;
flat in vec4 vReflectionX;
flat in vec4 vReflectionY;
flat in float vOpacity;
flat in float vGlossScale;
flat in vec3 vMirrorNormal;
uniform sampler2D uReflection;
uniform vec2 uReflectionScale;
uniform sampler2D uMatrixGlyphTex;
uniform vec3 uTint;
// A glossy reflector (a polished floor): the eye's position and how strong its reflection is; w 0 for a mirror.
uniform vec4 uGloss;
uniform float uPortal;
uniform float uReveal;
uniform float uRippleOnly;
// A shield's or a mirror's glyph crests in a colour of its own; a negative red keeps the Matrix green.
uniform vec3 uCrestTint;
uniform float uClipMaxY;
${CUTAWAY_GLSL}
uniform int uRippleActive;
uniform float uRippleTime;
uniform vec4 uRipples[${BL.mirrorRipples.CAPACITY}];
uniform sampler2D uBodyField;
uniform vec4 uBodyBounds;
uniform vec2 uBodyTexel;
uniform int uBodyContacts;
uniform int uBodyActive;
uniform vec4 uBodyWaves[${BL.mirrorBody.CAPACITY}];
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
float rippleHash(int n) {
  uint x = uint(n);
  x ^= x >> 16;
  x *= 2146121005u;
  x ^= x >> 15;
  x *= 2221713035u;
  x ^= x >> 16;
  return float(x >> 8) / 16777216.0;
}
vec4 bodyField(vec2 uv, int layer) {
  uv = clamp(uv, uBodyTexel * 0.5, vec2(1.0) - uBodyTexel * 0.5);
  return texture(uBodyField, vec2(uv.x, (uv.y + float(layer)) / ${BL.mirrorBody.CAPACITY + 1}.0));
}
void main() {
  if (cutaway(vWorld)) discard;
  // The ratio cancels perspective interpolation, recovering the original
  // planar depth. Glass inside the near plane still closes the cave entrance.
  gl_FragDepth = uGloss.w > 0.0 ? gl_FragCoord.z : clamp(0.5 * vClipDepth.x / vClipDepth.y + 0.5, 0.0, 1.0);
  // The mirror's reveal drains its pane from the top; a glossy floor has no pane to drain, and its own axis runs far
  // past the pane's height.
  if (uGloss.w <= 0.0 && uRippleOnly < 0.5 && vPortalUv.y > 1.0 - uReveal) discard;
  if (vOpacity < 1.0) {
    ivec2 pixel = ivec2(gl_FragCoord.xy) & 3;
    int rank = ((pixel.x & 1) ^ (pixel.y & 1)) * 8 + (pixel.y & 1) * 4
      + (((pixel.x >> 1) & 1) ^ ((pixel.y >> 1) & 1)) * 2 + ((pixel.y >> 1) & 1);
    if ((float(rank) + 0.5) / 16.0 >= vOpacity) discard;
  }
  vec2 displacement = vec2(0.0);
  float ringLight = 0.0, glyphCrest = 0.0;
  vec2 pixelFootprint = max(fwidth(vMirrorLocal) / 0.021, vec2(0.001));
  if (uPortal < 0.5 && uRippleActive > 0) {
    for (int i = 0; i < ${BL.mirrorRipples.CAPACITY}; i++) {
      vec4 wave = uRipples[i];
      if (wave.w <= 0.0) continue;
      vec2 offset = vMirrorLocal - wave.xy;
      float distance = length(offset);
      float radius = ${BL.mirrorRipples.START_RADIUS.toFixed(6)} + wave.z * ${BL.mirrorRipples.SPEED.toFixed(6)};
      float phase = (distance - radius) / ${BL.mirrorRipples.WIDTH.toFixed(6)};
      if (phase > 3.0 || phase < -5.5) continue;
      float primary = exp(-phase * phase);
      float trailingPhase = phase + 2.5;
      float trailing = exp(-trailingPhase * trailingPhase) * 0.28;
      float slope = (primary * phase + trailing * trailingPhase) * wave.w;
      displacement += offset / max(distance, 0.0001) * slope * 0.045;
      ringLight += (primary - trailing) * wave.w * 0.055;
      glyphCrest = max(glyphCrest, primary * smoothstep(${BL.mirrorRipples.GLYPH_THRESHOLD.toFixed(6)}, 0.85, wave.w));
    }
  }
  if (uPortal < 0.5 && (uBodyContacts > 0 || uBodyActive > 0)) {
    vec2 bodyUv = (vMirrorLocal - uBodyBounds.xy) / uBodyBounds.zw;
    if (uBodyContacts > 0) {
      vec4 field = bodyField(bodyUv, 0);
      float distance = (field.r - 0.5) * ${(BL.mirrorBody.RANGE * 2).toFixed(6)};
      float phase = (distance - 0.02) / 0.075;
      float contact = exp(-phase * phase) * field.a;
      glyphCrest = max(glyphCrest, contact * (0.66 + 0.06 * sin(uRippleTime * 3.0 + vMirrorLocal.y * 4.0)));
      ringLight += contact * 0.022;
    }
    for (int i = 0; i < ${BL.mirrorBody.CAPACITY}; i++) {
      vec4 wave = uBodyWaves[i];
      if (wave.y <= 0.0) continue;
      vec4 field = bodyField(bodyUv, i + 1);
      float distance = (field.r - 0.5) * ${(BL.mirrorBody.RANGE * 2).toFixed(6)};
      float phase = (distance - wave.x * ${BL.mirrorBody.SPEED.toFixed(6)}) / ${BL.mirrorBody.WIDTH.toFixed(6)};
      if (phase > 3.0 || phase < -5.5 || field.a < 0.5) continue;
      float primary = exp(-phase * phase);
      float trailingPhase = phase + 2.5;
      float trailing = exp(-trailingPhase * trailingPhase) * 0.28;
      vec2 gradient = field.gb * 2.0 - 1.0;
      gradient /= max(length(gradient), 0.0001);
      displacement += gradient * (primary * phase + trailing * trailingPhase) * wave.y * 0.045;
      ringLight += (primary - trailing) * wave.y * 0.055;
      glyphCrest = max(glyphCrest, primary * smoothstep(0.55, 0.85, wave.y));
    }
  }
  displacement *= min(1.0, 0.035 / max(length(displacement), 0.0001));
  // Perturb in the mirror's own plane, then project. A fixed screen-space
  // offset would slide the water rings when the camera moves or looks obliquely.
  vec3 color = vec3(max(0.0, ringLight));
  float effectAlpha = 0.0;
  if (uRippleOnly < 0.5) {
    vec4 rippled = vReflection + vReflectionX * displacement.x + vReflectionY * displacement.y;
    vec2 projectedUv = (rippled.xy / rippled.w * 0.5 + 0.5) * uReflectionScale;
    vec2 uv = mix(projectedUv, vPortalUv, uPortal);
    vec3 reflected = texture(uReflection, uv).rgb;
    if (uGloss.w > 0.0) {
      // A polished surface: its own shading stays (this pass adds), with the reflection softened over a few texels
      // and stronger the more grazing the view (Schlick's falloff from the floor's own share, uGloss.w).
      vec2 texel = 1.5 / vec2(textureSize(uReflection, 0));
      vec3 soft = (reflected * 2.0 + texture(uReflection, uv + vec2(texel.x, 0.0)).rgb + texture(uReflection, uv - vec2(texel.x, 0.0)).rgb
        + texture(uReflection, uv + vec2(0.0, texel.y)).rgb + texture(uReflection, uv - vec2(0.0, texel.y)).rgb) / 6.0;
      float facing = clamp(dot(normalize(uGloss.xyz - vWorld), vMirrorNormal), 0.0, 1.0);
      oColor = vec4(soft * vGlossScale * uGloss.w * (0.45 + 0.55 * pow(1.0 - facing, 4.0)), 1.0);
      oBright = vec4(0.0);
      return;
    }
    float sheen = pow(max(0.0, 1.0 - abs(fract((vWorld.x + vWorld.y) * 0.22) - 0.5) * 7.0), 5.0) * 0.08;
    color = mix(reflected, uTint, 0.1) + sheen + ringLight;
  }
  if (glyphCrest > 0.0) {
    // The crest briefly reveals the same falling green streams as the cave,
    // including their moving cells, changing runes and bright leading tips.
    float grid = vMirrorLocal.x / 0.12;
    int stream = int(floor(grid));
    int train = 7 + int(floor(rippleHash(stream) * 6.0));
    int sequence = train + 2 + int(floor(rippleHash(stream + 41) * 5.0));
    float speed = 0.56 + rippleHash(stream + 19) * 0.64;
    float phase = rippleHash(stream + 73) * float(sequence) * 0.13;
    float movingGrid = (-vMirrorLocal.y - uRippleTime * speed - phase) / 0.13;
    int flowCell = int(floor(movingGrid));
    int position = flowCell % sequence;
    if (position < 0) position += sequence;
    if (position < train) {
      vec2 local = vec2((fract(grid) - 0.5) * 0.12, (0.5 - fract(movingGrid)) * 0.13);
      vec2 pixelCoord = vec2(local.x / 0.021 + 2.0, 3.0 - local.y / 0.021);
      ivec2 pixel = ivec2(floor(pixelCoord));
      if (pixel.x >= 0 && pixel.x < 4 && pixel.y >= 0 && pixel.y < 6) {
        int glyph = (abs(stream * 73 + flowCell * 151) + int(floor(uRippleTime * 20.0))) & 7;
        float mask = texelFetch(uMatrixGlyphTex, ivec2(glyph * 6 + 1 + pixel.x, 5 - pixel.y), 0).r;
        vec2 coverage = 1.0 - smoothstep(vec2(0.38) - pixelFootprint * 0.5, vec2(0.38) + pixelFootprint * 0.5, abs(fract(pixelCoord) - 0.5));
        float alpha = glyphCrest * mask * coverage.x * coverage.y * 0.82;
        float glow = (0.58 + rippleHash(stream + 101) * 0.36) * (0.48 + float(position + 1) / float(train) * 0.52);
        float tip = position == train - 1 ? 1.0 : position == train - 2 ? 0.55 : 0.0;
        vec3 base = (glyph & 1) == 0 ? vec3(24.0, 220.0, 74.0) : vec3(70.0, 255.0, 112.0);
        vec3 green = mix(base / 255.0 * mix(0.78, 1.15, glow), vec3(0.84, 1.0, 0.89), tip * 0.88);
        vec3 crest = uCrestTint.r < 0.0 ? green : mix(uCrestTint * mix(0.78, 1.15, glow), vec3(0.9, 0.97, 1.0), tip * 0.88);
        if (uRippleOnly > 0.5) {
          // Premultiplied glyphs reveal the actual scene behind this plane;
          // the faint crest adds light without an opaque reflection or tint.
          color = color * (1.0 - alpha) + crest * alpha;
          effectAlpha = alpha;
        } else color = mix(color, crest, alpha);
      }
    }
  }
  if (uRippleOnly > 0.5 && max(max(color.r, color.g), color.b) < 0.0001) discard;
  oColor = vec4(color, uRippleOnly > 0.5 ? effectAlpha : 1.0);
  oBright = vec4(0.0);
}`;
  const SHARD_FS = `#version 300 es
precision highp float;
precision highp int;
in vec3 vWorld;
flat in vec3 vMirrorNormal;
flat in float vOpacity;
uniform samplerCube uEnvironment;
${VIEW_DIRECTION_GLSL}
uniform vec3 uTint;
uniform float uClipMaxY;
${CUTAWAY_GLSL}
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
void main() {
  if (cutaway(vWorld, vOpacity)) discard;
  vec3 direction = reflect(-normalize(viewTowardEye(vWorld)), normalize(vMirrorNormal));
  oColor = vec4(mix(texture(uEnvironment, direction).rgb, uTint, 0.04), 1.0);
  oBright = vec4(0.0);
}`;
  const QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;
  const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvViewProj;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uMoonSunDir;
uniform mat3 uStarMatrix;
uniform float uStars;
uniform float uTime;
uniform float uHazeDrop;
uniform float uClouds;
uniform vec4 uSea;
uniform vec2 uSeaEye;
uniform vec2 uSeaFog;
uniform vec3 uSeaFogColor;
// The fog veil: rgb the fog's colour, a its share of everything the sky pass draws (0 leaves the sky as it was).
uniform vec4 uFogVeil;
layout(location=0) out vec4 oColor;
layout(location=1) out vec4 oBright;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float valueNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += valueNoise(p) * a;
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return v;
}
float moonCrater(vec2 p, vec2 centre, float radius) {
  float r = length(p - centre) / radius;
  return 0.12 * (smoothstep(0.7, 0.9, r) - smoothstep(0.9, 1.1, r))
    + 0.06 * (1.0 - smoothstep(0.25, 0.8, r));
}
float moonBasin(vec2 p, vec4 bounds) {
  return length((p - bounds.xy) / bounds.zw);
}
float moonAlbedo(vec2 p) {
  // Approximate near-side outlines, north up and lunar east right. Positions
  // follow the USGS mare catalog; shapes follow NASA's LRO near-side image:
  // https://science.nasa.gov/resource/lunar-near-side/
  // Keep these bounds in sync with Canvas MOON_BASINS.
  float grain = fbm(p * 8.0 + vec2(21.7, 8.3));
  float basin = moonBasin(p, vec4(-0.72, 0.25, 0.19, 0.38)); // Procellarum's western expanse
  basin = min(basin, moonBasin(p, vec4(-0.59, 0.53, 0.19, 0.23)));
  basin = min(basin, moonBasin(p, vec4(-0.62, -0.08, 0.20, 0.15)));
  basin = min(basin, moonBasin(p, vec4(-0.211, 0.570, 0.30, 0.25))); // Imbrium
  basin = min(basin, moonBasin(p, vec4(-0.32, 0.12, 0.27, 0.16))); // Insularum
  basin = min(basin, moonBasin(p, vec4(-0.36, -0.15, 0.17, 0.12))); // Cognitum
  basin = min(basin, moonBasin(p, vec4(0.280, 0.458, 0.18, 0.18))); // Serenitatis
  basin = min(basin, moonBasin(p, vec4(0.507, 0.145, 0.21, 0.22))); // Tranquillitatis
  basin = min(basin, moonBasin(p, vec4(0.824, 0.279, 0.085, 0.145))); // Isolated Crisium
  basin = min(basin, moonBasin(p, vec4(0.798, -0.136, 0.12, 0.23))); // Fecunditatis
  basin = min(basin, moonBasin(p, vec4(0.548, -0.262, 0.085, 0.095))); // Nectaris
  basin = min(basin, moonBasin(p, vec4(-0.278, -0.352, 0.21, 0.20))); // Nubium
  basin = min(basin, moonBasin(p, vec4(-0.567, -0.414, 0.095, 0.11))); // Humorum
  basin = min(basin, moonBasin(p, vec4(0.069, 0.228, 0.075, 0.065))); // Vaporum
  basin = min(basin, moonBasin(p, vec4(-0.38, 0.79, 0.20, 0.035))); // Frigoris' broken northern band
  basin = min(basin, moonBasin(p, vec4(-0.05, 0.855, 0.24, 0.035)));
  basin = min(basin, moonBasin(p, vec4(0.28, 0.815, 0.18, 0.032)));
  float plains = 1.0 - smoothstep(0.82, 1.02, basin + (grain - 0.5) * 0.22);
  float albedo = mix(0.92, 0.53, plains) + (grain - 0.5) * 0.10;
  albedo += moonCrater(p, vec2(-0.14, -0.695), 0.025); // Tycho
  albedo += moonCrater(p, vec2(-0.323, 0.167), 0.027); // Copernicus
  albedo += moonCrater(p, vec2(-0.61, 0.14), 0.012); // Kepler
  albedo += moonCrater(p, vec2(-0.65, 0.43), 0.012); // Aristarchus
  return clamp(albedo, 0.4, 1.0);
}
void main() {
  vec4 far = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(far.xyz / far.w);
  float hazeY = d.y + uHazeDrop;
  // Altitude lowers the haze bank, not the celestial horizon. Sea-facing rays
  // must contain no direct sun, moon or stars, including their bloom source.
  float skyMask = smoothstep(0.0, 0.005, d.y);
  vec3 col = mix(uHorizon, uZenith, smoothstep(-0.02, 0.5, hazeY));
  col = mix(col, uHorizon * 0.55, smoothstep(0.0, 0.5, -hazeY));
  float sd = max(dot(d, uSunDir), 0.0);
  float sunDisc = pow(sd, 600.0) * (1.0 - uStars);
  vec3 sun = uSun * (sunDisc + pow(sd, 6.0) * 0.18 * (1.0 - uStars));
  float moonDot = dot(d, uMoonDir);
  // Haze in front of the moon diffuses it rather than only tinting it: low in the haze bank, behind thin cloud,
  // or washed out by daylight, its edge, its terminator and its markings all soften.
  float moonHaze = clamp(max(1.0 - smoothstep(0.02, 0.4, uMoonDir.y + uHazeDrop), 0.5 * (1.0 - uStars)) + 0.5 * uClouds, 0.0, 1.0);
  float moonEdge = max(fwidth(moonDot), 0.000005), moonSoft = moonHaze * 0.0011;
  float moonDisc = smoothstep(0.9985 - moonEdge - moonSoft, 0.9985 + moonEdge + moonSoft * 0.35, moonDot);
  vec3 moon = vec3(0.0), moonBright = vec3(0.0);
  if (moonDisc > 0.0 && skyMask > 0.0) {
    float moonOpacity = moonDisc * mix(0.3, 1.0, uStars);
    vec3 moonOffset = (d - uMoonDir * moonDot) / sqrt(0.003);
    float moonDepth = sqrt(max(0.0, 1.0 - dot(moonOffset, moonOffset)));
    vec3 moonNormal = moonOffset - uMoonDir * moonDepth;
    vec3 moonUp = abs(uMoonDir.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0);
    vec3 moonRight = normalize(cross(uMoonDir, moonUp));
    moonUp = cross(moonRight, uMoonDir);
    float albedo = mix(moonAlbedo(vec2(dot(moonOffset, moonRight), dot(moonOffset, moonUp))), 0.86, moonHaze * 0.6);
    float moonLight = dot(moonNormal, uMoonSunDir);
    float moonLit = smoothstep(-0.015 - moonHaze * 0.12, 0.015 + moonHaze * 0.12, moonLight);
    vec3 moonDay = vec3(0.8, 0.79, 0.76) * albedo * (0.18 + 0.82 * sqrt(max(0.0, moonLight)));
    vec3 earthshine = vec3(0.1, 0.11, 0.14) * albedo * (0.85 + 0.15 * moonDepth);
    // Earthshine fills the shadowed side at night; by day it still shows faintly, a dimmer disc behind the lit part.
    vec3 moonSurface = mix(mix(col, earthshine, mix(0.45, 1.0, uStars)), moonDay, moonLit);
    // Keep the shadowed terrain visible and the lit terrain clear of bloom.
    moon = (moonSurface - col) * moonOpacity;
    moonBright = moonDay * moonLit * moonOpacity * 0.06;
  }
  vec3 stars = vec3(0.0);
  if (uStars > 0.002 && skyMask > 0.0) {
    vec3 starD = normalize(uStarMatrix * d);
    vec3 a = abs(starD);
    vec2 f;
    float face;
    if (a.x >= a.y && a.x >= a.z) { f = starD.yz / a.x; face = starD.x > 0.0 ? 0.0 : 1.0; }
    else if (a.y >= a.z) { f = starD.xz / a.y; face = starD.y > 0.0 ? 2.0 : 3.0; }
    else { f = starD.xy / a.z; face = starD.z > 0.0 ? 4.0 : 5.0; }
    f = (f * 0.5 + 0.5) * 48.0;
    vec2 cell = floor(f) + face * 97.0;
    float h = hash(cell);
    if (h < 0.14) {
      float h2 = hash(cell + 17.3);
      float h3 = hash(cell + 41.7);
      float r = 0.12 + h2 * 0.18;
      float pt = 1.0 - smoothstep(0.0, r, length(fract(f) - 0.5));
      float twinkle = 0.75 + 0.25 * sin(uTime * (2.0 + h3 * 3.0) + h3 * 6.28);
      float s = pt * (0.5 + 0.5 * h2) * twinkle * uStars * smoothstep(0.0, 0.15, d.y);
      stars = mix(vec3(1.0), vec3(0.75, 0.85, 1.0), h3) * s;
    }
  }
  stars *= 1.0 - moonDisc;
  // The sea far below the island: the view ray meets a level plane, waves from two drifting noise fields bend
  // its normal, the sky reflects by Fresnel, the sun glints, crests foam, and it hazes into the horizon.
  if (uSea.x > 0.0 && d.y < -0.0005) {
    float t = (uSea.y - uSea.z) / d.y;
    vec2 p = uSeaEye + d.xz * t;
    float e = 0.6;
    float h0 = fbm(p * 0.045 + vec2(uTime * 0.02, uTime * 0.013)), hx = fbm((p + vec2(e, 0.0)) * 0.045 + vec2(uTime * 0.02, uTime * 0.013)), hz = fbm((p + vec2(0.0, e)) * 0.045 + vec2(uTime * 0.02, uTime * 0.013));
    // Rolling swells over the ripples: three wave trains travelling their own ways, tilting the surface and
    // whitening their crests, eased out with distance so the far sea does not shimmer.
    float s1 = dot(p, vec2(0.8, 0.6)) * 0.09 - uTime * 0.9, s2 = dot(p, vec2(-0.3, 0.954)) * 0.13 - uTime * 1.1, s3 = dot(p, vec2(0.97, -0.243)) * 0.21 - uTime * 1.5;
    float near = 1.0 - smoothstep(250.0, 900.0, t);
    vec2 slope = (vec2(0.8, 0.6) * cos(s1) * 0.32 + vec2(-0.3, 0.954) * cos(s2) * 0.2 + vec2(0.97, -0.243) * cos(s3) * 0.11) * near;
    float crest = (sin(s1) * 0.5 + sin(s2) * 0.3 + sin(s3) * 0.2) * near;
    vec3 n = normalize(vec3((h0 - hx) * 2.2 - slope.x, 1.0, (h0 - hz) * 2.2 - slope.y));
    vec3 r = reflect(d, n);
    float fres = 0.08 + 0.92 * pow(1.0 - max(dot(-d, n), 0.0), 5.0);
    vec3 skyR = mix(uHorizon, uZenith, smoothstep(0.0, 0.5, r.y));
    float day = 1.0 - uStars;
    vec3 deep = mix(vec3(0.04, 0.06, 0.12), vec3(0.03, 0.34, 0.52), day);
    vec3 shallow = mix(vec3(0.05, 0.09, 0.15), vec3(0.06, 0.55, 0.62), day);
    vec3 water = mix(shallow, deep, smoothstep(0.35, 0.65, h0));
    water = mix(water, skyR, fres);
    // The sea takes the sky's own colour, warm at dusk and dim at night, over its daytime blues.
    water *= mix(vec3(1.0), uHorizon * 1.35, 0.4);
    water += uSun * pow(max(dot(r, uSunDir), 0.0), 220.0) * 3.0 * day;
    water += vec3(0.85, 0.95, 1.0) * smoothstep(0.66, 0.74, h0) * 0.22 * day;
    water += vec3(0.9, 0.97, 1.0) * smoothstep(0.62, 0.9, crest + (h0 - 0.5) * 0.8) * 0.28 * day;
    // Match the sky at this viewing angle, including its altitude-shifted haze.
    // A fixed uHorizon here left an orange/blue seam at dusk. Keep distant haze
    // farther out as the eye climbs, retaining visible water below a high dive.
    float lift = max(0.0, uSea.z - uSea.y - 120.0);
    float haze = smoothstep(160.0 + lift * 1.2, 900.0 + lift * 2.5, t);
    // A scene that asks for it (seaFog) hazes the sea into its own fog's colour at its own distances, so anything
    // the fog swallows vanishes into the water behind it rather than standing out against the sky's colour there;
    // its fog is the horizon's colour, so the horizon stays seamless.
    if (uSeaFog.y > uSeaFog.x) col = mix(uSeaFogColor, water, 1.0 - smoothstep(uSeaFog.x, uSeaFog.y, t));
    // At sea level the distance haze may not finish before the ray cutoff;
    // fade water out there too so the horizon stays continuous at every height.
    else col = mix(col, water, (1.0 - haze) * smoothstep(0.0005, 0.01, -d.y));
  }
  // Painted cumulus on a plane over the world, drifting with time: lit toward the sun, grey underneath,
  // taking the horizon's colour at dusk and dimming to the night sky. They thin out toward the horizon.
  float cover = 0.0;
  if (uClouds > 0.0 && d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
    float n = fbm(p);
    cover = smoothstep(1.0 - uClouds, 1.0 - uClouds + 0.22, n) * smoothstep(0.0, 0.18, d.y);
    float lit = clamp(0.62 + (n - fbm(p + uSunDir.xz * 0.35)) * 3.0, 0.3, 1.1);
    vec3 day = mix(vec3(0.78, 0.82, 0.9), vec3(1.0, 0.98, 0.95), lit) + uSun * 0.25 * lit;
    vec3 night = mix(uZenith, uHorizon, 0.5) * (0.7 + 0.5 * lit);
    vec3 cloudCol = mix(day, night, uStars);
    cloudCol = mix(cloudCol, uHorizon * 1.05, smoothstep(0.35, 0.0, d.y) * 0.6);
    col = mix(col, cloudCol, cover * 0.92);
    sun *= 1.0 - cover * 0.85;
    moon *= 1.0 - cover;
    moonBright *= 1.0 - cover;
    stars *= 1.0 - cover;
  }
  // A sea fogged into its haze (seaFog) carries that haze up over the horizon, so the sky meets the sea in the
  // fog's own colour with no line between them, clouds and all.
  if (uSeaFog.y > uSeaFog.x && d.y > -0.0005) {
    float veil = 1.0 - smoothstep(0.0, 0.32, d.y);
    col = mix(col, uSeaFogColor, veil);
    sun *= 1.0 - veil; moon *= 1.0 - veil; moonBright *= 1.0 - veil; stars *= 1.0 - veil;
  }
  // A scene's fog veil takes the whole sky (gradient, sea, clouds, sun, moon and stars) into the fog's colour.
  if (uFogVeil.a > 0.0) {
    float keep = 1.0 - uFogVeil.a;
    col = mix(col, uFogVeil.rgb, uFogVeil.a);
    sun *= keep; moon *= keep; moonBright *= keep; stars *= keep; sunDisc *= keep;
  }
  oColor = vec4(col + (sun + moon + stars) * skyMask, 1.0);
  oBright = vec4((uSun * sunDisc * 0.6 + moonBright + stars * 0.35) * skyMask, 1.0);
}`;
  const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 oColor;
void main() {
  float w[5] = float[](0.227027, 0.1945946, 0.1216216, 0.054054, 0.016216);
  vec3 sum = texture(uTex, vUv).rgb * w[0];
  for (int i = 1; i < 5; i++) {
    vec2 o = uDir * float(i);
    sum += texture(uTex, vUv + o).rgb * w[i];
    sum += texture(uTex, vUv - o).rgb * w[i];
  }
  oColor = vec4(sum, 1.0);
}`;
  // Display grade over every scene: obscurance, two bloom radii, a soft shoulder that rolls hot light off instead
  // of clipping it, a soft S curve, rich animation-cel saturation, cool shadows under warm highlights, vignette
  // and dither.
  const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uBloomWide;
uniform float uBloomStrength;
uniform sampler2D uDepth;
uniform vec4 uShaft;
uniform vec3 uShaftColor;
out vec4 oColor;
void main() {
  vec3 col = texture(uScene, vUv).rgb;
  // Sun shafts: open sky marched toward the sun's place on screen, so the light streams past every
  // silhouette standing in front of it.
  if (uShaft.z > 0.0) {
    vec2 march = (uShaft.xy - vUv) / 28.0;
    vec2 uv = vUv + march * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float light = 0.0, w = 1.0;
    for (int i = 0; i < 28; i++) {
      light += step(0.99999, texture(uDepth, uv).r) * w;
      w *= 0.955;
      uv += march;
    }
    vec2 a = (vUv - uShaft.xy) * vec2(uShaft.w, 1.0);
    col += uShaftColor * light / 28.0 * uShaft.z * (1.0 - smoothstep(0.0, 0.9, length(a)));
  }
  col += (texture(uBloom, vUv).rgb + texture(uBloomWide, vUv).rgb * 0.7) * uBloomStrength;
  vec3 hot = max(col - 0.82, 0.0);
  col = min(col, 0.82) + 0.18 * (1.0 - exp(-hot / 0.18));
  // A gentle S curve whose toe is lifted, so shaded faces keep their colour instead of sinking to black.
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.14);
  col += (1.0 - smoothstep(0.0, 0.25, col)) * 0.025;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, 1.2), 0.0);
  col *= mix(vec3(0.95, 0.99, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.75, l));
  vec2 q = vUv - 0.5;
  col *= 1.0 - 0.16 * smoothstep(0.3, 0.9, dot(q, q) * 2.2);
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  oColor = vec4(col, 1.0);
}`;
  // Apple's tile-based GPUs remove hidden surfaces in hardware, so the depth prepass only adds a second submission
  // of every opaque draw: on an M1 Pro, skipping it raised every tier 10-20% (low 64 to 77 fps, medium 55 to 62, high
  // 45 to 51 at the landing view). Only a named Apple silicon GPU counts: Chrome's "ANGLE (Apple, ANGLE Metal Renderer:
  // Apple M1 Pro, ...)", Firefox's "Apple M1, or similar". Safari answers "Apple GPU" whatever the hardware, and
  // Chrome's Metal backend on an Intel or AMD Mac also says "ANGLE (Apple, ...)", so those keep the prepass.
  const APPLE_SILICON = /\bApple M\d+\b/;
  const tileBasedGpu = (renderer, unmasked) => {
    const named = String(renderer);
    if (named !== "WebKit WebGL") return APPLE_SILICON.test(named);
    const real = unmasked();
    return real != null && APPLE_SILICON.test(String(real));
  };
  const depthPrepassEnabled = (settings, tileBased, override, rigMode) => !rigMode
    && (override === "1" || override !== "0" && settings.prepass && !tileBased);
  const isSupported = () => {
    try {
      const probe = document.createElement("canvas");
      return !!probe.getContext("webgl2");
    } catch {
      return false;
    }
  };
  const createRenderer = (canvas, { quality = "high" } = {}) => {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 unavailable");
    // Hoisted so the per-frame resolve allocates no draw-buffer arrays.
    const DRAW_COLOR = [gl.COLOR_ATTACHMENT0, gl.NONE];
    const DRAW_BRIGHT = [gl.NONE, gl.COLOR_ATTACHMENT1];
    const DRAW_BOTH = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
    let settings = QUALITY[quality] || QUALITY.high;
    let qualityName = QUALITY[quality] ? quality : "high";
    // The explicit A/B override, under debug only, applies on every GPU and tier; rigs retain their own programs.
    const pageParams = new URLSearchParams(location.search), prepassOverride = pageParams.has("debug") ? pageParams.get("prepass") : null;
    let collectNear = 0.2;
    // Firefox names the GPU in RENDERER (and warns about the debug extension); Chrome and Safari mask it there and
    // answer through the extension.
    const tileBased = tileBasedGpu(gl.getParameter(gl.RENDERER), () => {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
    });
    // `scale` is a scene's own share of the tier's pixel density (`setScale`), never under the 0.75 floor.
    let width = 0, height = 0, dpr = 1, pw = 0, ph = 0, scale = 1;
    const LOST_FRAMES = 900;
    let lost = false, lostFrames = 0;
    const size = { width: 0, height: 0 };
    const view = mat4.create();
    const proj = mat4.create();
    const viewProj = mat4.create();
    const lightView = mat4.create();
    const lightProj = mat4.create();
    const lightViewProj = mat4.create();
    const P4 = new Float32Array(4);
    const MIRROR_POINT = new Float32Array(3);
    const MIRROR_CLIP = new Float32Array(4);
    const MIRROR_RECT = new Float32Array(4);
    const curveView = mat4.create(), curveReflection = mat4.create();
    const planarCorners = new Float64Array(40), clippedCorners = new Float64Array(40);
    const curvePlanes = new Float64Array(20), curveA = new Float64Array(30), curveB = new Float64Array(30);
    const REFLECTOR_CENTER = new Float32Array(3), REFLECTOR_NORMAL = new Float32Array(3);
    const mirrorView = mat4.create();
    const mirrorProj = mat4.create(), mirrorInverseProj = mat4.create(), mirrorClipCorner = new Float32Array(4);
    const mirrorViewProj = mat4.create();
    const mirrorCapturedViewProj = mat4.create();
    const invViewProj = mat4.create();
    const mirrorInvViewProj = mat4.create();
    const FRUSTUM = new Float32Array(24), LIGHT_FRUSTUM = new Float32Array(24), MIRROR_FRUSTUM = new Float32Array(24);
    const CENTER = new Float32Array(3), CULL = new Float64Array(4);
    let culled = 0, drawn = 0, suppressed = 0, smallCulled = 0, shadowPassCount = 0, rippleSurfaces = 0, rippleWaves = 0;
    // Frame counters in the manner of Three.js's renderer.info: draw calls, triangles and instances per pass, counted
    // where each draw is issued, published whole at the next frame's start and read through `stats.info`.
    // `?debug=1&glstats=1` adds GL call counts and a GPU frame timer; both wrap the context, so they stay opt-in.
    const infoLive = new Float64Array(INFO_PASSES.length * 3);
    let infoPass = 0, captureProfile = null, captureGeometry = null;
    const infoPassOf = () => ({ calls: 0, triangles: 0, instances: 0 });
    const info = { calls: 0, triangles: 0, instances: 0, passes: {}, gl: null, gpuMs: null, gpuMsMean: null };
    for (const name of INFO_PASSES) info.passes[name] = infoPassOf();
    const countDraw = (corners, instances) => {
      const o = infoPass * 3;
      if (captureProfile && captureGeometry) captureProfile.set(captureGeometry, (captureProfile.get(captureGeometry) || 0) + corners / 3 * instances);
      infoLive[o]++;
      infoLive[o + 1] += corners / 3 * instances;
      infoLive[o + 2] += instances;
    };
    const glStats = pageParams.has("debug") && pageParams.get("glstats") === "1" ? createGlStats(gl) : null;
    if (glStats) info.gl = glStats.last;
    const publishInfo = () => {
      info.calls = info.triangles = info.instances = 0;
      for (let p = 0; p < INFO_PASSES.length; p++) {
        const out = info.passes[INFO_PASSES[p]], o = p * 3;
        out.calls = infoLive[o]; out.triangles = infoLive[o + 1]; out.instances = infoLive[o + 2];
        info.calls += out.calls; info.triangles += out.triangles; info.instances += out.instances;
      }
      infoLive.fill(0);
      infoPass = 0;
      if (glStats) { glStats.publish(); info.gpuMs = glStats.gpuMs; info.gpuMsMean = glStats.gpuMsMean; }
    };
    // Static casters live in a cached depth map (res.shadow.staticFb) baked under shadowBaked; the working map
    // starts each frame as a copy of it and takes only the moving casters.
    let shadowFrame = 0, shadowBake = 0, shadowBakedCount = 0, shadowStaticValid = false, shadowSubset = 0, shadowDraws = 0, shadowStaticRebuilds = 0;
    const shadowPrev = new Float32Array(16), shadowBaked = new Float32Array(16);
    const mirrorEye = { x: 0, y: 0, z: 0 };
    const mirrorTarget = { x: 0, y: 0, z: 0 };
    const mirrorUp = { x: 0, y: 1, z: 0 };
    const records = new Map();
    // Refilled in place every frame (`activeCount` during collect), so its backing store is never dropped and regrown.
    const activeRecords = [];
    // Keep collect order for translucent layers. Each camera and reflection can then visit only
    // records that participate in its sparse material passes.
    const glassRecords = [], blendRecords = [], lineRecords = [], stageRecords = [null, [], [], []];
    const clearPassRecords = () => {
      glassRecords.length = blendRecords.length = lineRecords.length = 0;
      stageRecords[1].length = stageRecords[2].length = stageRecords[3].length = 0;
    };
    let activeCount = 0;
    // scene.js's three ancestor-flag walks, memoised per render: the flags they read are set by scene updates and
    // stay frozen while a frame renders. Walking up to a cached ancestor serves every descendant of that chain. The
    // memo lives on the node, stamped with the render it belongs to, so a render starts with one increment.
    let memoFrame = 0;
    const matrixModeOf = (node) => {
      if (node.modeFrame === memoFrame) return node.modeMemo;
      let mode;
      if (node.matrixNative) mode = 5;
      else if (node.matrixLiving) mode = 2;
      else if (node.matrixCloud) mode = 4;
      else {
        const ancestor = node.parent ? matrixModeOf(node.parent) : 0;
        mode = ancestor === 5 || ancestor === 2 || ancestor === 4 ? ancestor : node.matrixEmissiveLiving || node.matrixSignLiving ? 3 : ancestor;
      }
      node.modeFrame = memoFrame;
      node.modeMemo = mode;
      return mode;
    };
    const hiddenFromCamera = (node) => {
      if (node.cameraFrame === memoFrame) return node.cameraMemo;
      const hidden = !!(node.cameraHidden || node.parent && hiddenFromCamera(node.parent));
      node.cameraFrame = memoFrame;
      node.cameraMemo = hidden;
      return hidden;
    };
    const hiddenFromCutaway = (node) => {
      if (node.cutawayFrame === memoFrame) return node.cutawayMemo;
      const hidden = !!(node.cutawayWholeHidden || node.parent && hiddenFromCutaway(node.parent));
      node.cutawayFrame = memoFrame;
      node.cutawayMemo = hidden;
      return hidden;
    };
    let dsbGPU=null;
    // PROTOTYPE: a scene at sea level can switch off the hub's dropped haze horizon (`hazeDrop: 0`).
    let skyHaze=1;
    // The frame's fog veil (`fogVeil`, 0 to 1, only with `fog`): the sky, the clear colour and every geometry's
    // fogPierce (but a `fogKeep` one's) give up that share to the fog. `veiledClear` holds the clear colour it mixes.
    let fogVeil = 0;
    const veiledClear = new Float32Array(3);
    // The render's `relit` gain (1 when unused) and the upright cylinders it lights (`relitBodies`: x, z, radius,
    // bottom, top for each of `relitCount`, at most RELIT_MAX): what lies inside one has its light multiplied by it.
    let relitGain = 1, relitCount = 0;
    const relitA = new Float32Array(RELIT_MAX * 4), relitTop = new Float32Array(RELIT_MAX);
    const canvasSurfaces = new WeakMap();
    let pictureDim = 1, pictureEye = null, pictureTime = 0;
    // The frame's fog over pictures (`pictureFog`, only with `fog`): its colour and range, which pictures otherwise do
    // without. Each picture takes it as a mesh does, less its fogPierce (`fogKeep` and the veil as `uFogPierce` has them).
    let pictureFog = false, pictureFogColor = null, pictureFogA = 0, pictureFogB = 1;
    let canvasSurfaceSerial = 0;
    const res = { programs: {}, fbo: null, shadow: null, bloom: null, quadVao: null, matrixTexture: null };
    const mirror = { node: null, record: null, geometry: null, program: null, programReady: false, fb: null, tex: null, depth: null, width: 0, height: 0, renderWidth: 0, renderHeight: 0, capturedWidth: 0, capturedHeight: 0, portal: false, reveal: 0, frontFacing: false, walkThrough: false, captureValid: false, readable: false, bodyTex: null, bodyState: null, bodyVersion: -1, shards: 0, query: null, queryPending: false, occluded: false, frame: 0, cadence: 1 };
    const environment = { program: null, ready: false, fb: null, tex: null, depth: null, size: 0, next: 0, valid: 0, frame: 0, origin: new Float32Array(3) };
    // Reflectors: plain planar mirrors a scene may hold several of (the factory's peer shields), each with a capture
    // of its own, drawn with the mirror's program and their ripples. The mirror above stays the one mirror with
    // panels, a body and a portal. The reflector covering most of the screen captures every frame and the others take
    // turns, one a frame, so a scene pays two reflection passes at most; one waiting its turn shows its last capture.
    // A reflector needs a geometry of its own, which keys its capture. `reflectorPass` is the record a capture leaves
    // out (null in the eye's pass, which draws every reflector itself).
    // A single streamed upload per pose; a replacement store keeps in-flight draws alive
    // while stable offsets let the same VAOs read consecutive poses.
    const instanceStream = { buffer: null, data: null, capacity: 0, bytes: 0, end: 0, layout: 1, trimFrame: -1, trimSince: -1 };
    const reflectorNodes = [], reflectorTargets = new Map();
    let reflectorTurn = 0, reflectorPass = null, reflectorFrame = 0, glossClock = 0;
    let reducedCapture = false, cameraFeedCapture = false, cameraFeedRoom = false, cameraFeedSource = null, cameraFeedTurn = 0;
    const viewNodes = new WeakMap();
    let scopedView = false, collectingCapture = false, viewInstances = 0, captureOnlyInstances = 0;
    // A frame with fog that asks for it (`fogCull: true`) draws nothing whose bound lies wholly past the fog's end
    // (`fogFar`), where the fog has made it the fog's own colour: its sphere's nearest point beyond `fogCull` from the eye
    // (`fogEye`), in no pass. A geometry that shows through the fog (`fogPierce`) or is a picture is drawn as before. It
    // is the scene's to ask: only where nothing past the fog shows either (a fogged sky, `seaFog`, and no stars or
    // pierce geometry beyond), or a fogged wall dropped would let what lay behind it show.
    let fogCull = Infinity;
    const fogEye = [0, 0, 0];
    const pastFog = (geometry, s, o) => {
      if (fogCull === Infinity || geometry.fogPierce || geometry.imageSurface) return false;
      const dx = s[o] - fogEye[0], dy = s[o + 1] - fogEye[1], dz = s[o + 2] - fogEye[2], r = s[o + 3] + fogCull;
      return dx * dx + dy * dy + dz * dz > r * r;
    };
    let cameraFeedLast = -Infinity, cameraFeedFrameAt = 0, cameraFeedFrameMs = 16.7, cameraFeedLastPriority = false;
    let cameraFeedLevel = 1, cameraFeedGoodMs = 0, cameraFeedBadMs = 0, cameraFeedHoldUntil = 0, cameraFeedDetail = 0;
    const cameraFeedCandidates = [];
    let cameraFeedFocusedSource = null;
    const cameraFeedRank = (a, b) => (b.enhanced ? 2 : b.prewarm ? 1 : 0) - (a.enhanced ? 2 : a.prewarm ? 1 : 0) || b.mosaicSize - a.mosaicSize || b.screenSize - a.screenSize;
    const cameraFeedWidth = feed => {
      const width = feed.detail === 3 ? 1024 : feed.detail === 2 ? 512 : feed.detail === 1 ? 256 : qualityName === "low" || !feed.roomBackground ? 192 : 256;
      // Preserve the original 6x6's pixels per tile as the selected grid grows.
      // Hover uses the same target only when its extra detail was admitted.
      return feed.detail > 0 && (feed.enhanced || feed.prewarm && feed.detail > feed.adaptiveLevel)
        ? Math.ceil(width * Math.max(1, (feed.focusSize || 6) / 6) / 16) * 16 : width;
    };
    let cameraFeedBlendClock = 0, canvasPreviousTexture = null;
    // Glass (`geometry.glass`, its see-through alpha) draws after everything opaque and the sky, blended and leaving
    // the depth alone, back faces first so a tube shows its far wall through its near one. `glassPass` is set while it
    // draws; every other pass leaves glass out.
    let glassPass = false;
    // A picture with `blend` ("add" for light, "alpha" for a soft-edged one) draws only in its own pass after glass:
    // blended, the depth read and left alone.
    let blendPass = false;
    const mirrorDebug = {
      active: false, faux: false, portal: false, reveal: 0, surfaceDrawn: false, captureValid: false, width: 0, height: 0, textureWidth: 0, textureHeight: 0, samples: 0, allocationCount: 0, reflectionPassCount: 0, skippedPassCount: 0, resources: 0, captureExcluded: false, reflectionOnlyCount: 0, planeDistance: 0, ripples: 0, bodyContacts: 0, bodyWaves: 0,
      cameraPosition: new Float32Array(3), cameraTarget: new Float32Array(3), planeCenter: new Float32Array(3), planeNormal: new Float32Array(3), capturedViewProj: mirrorCapturedViewProj, shardsDrawn: 0, environmentPassCount: 0, environmentFaces: 0, environmentSize: 0, environmentResources: 0, skipReason: "none"
    };
    // Compiles without blocking; ready flips once linked.
    let parallel = null;
    let programs = null, rigPrograms = null, rigProgramsReady = false, rigProgramsRequested = false, rigMode = false, rigFailure = null;
    let maxSamples = 0; // Context capability; querying during a tier change can wait for outstanding GPU work.
    let ready = false, cutawayMaxY = 1e6, cutawayCount = 0, cutawayFade = 0, cutawayFrame = 0, cutawayCloudY = 0, cutawayCloudMix = 0;
    const cutawayRegions = new Float32Array(32), cutawayBounds = new Float32Array(32);
    let failure = null;
    const compile = (vs, fs, uniforms) => {
      const make = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        return sh;
      };
      const prog = gl.createProgram();
      const v = make(gl.VERTEX_SHADER, vs), f = make(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(prog, v);
      gl.attachShader(prog, f);
      gl.linkProgram(prog);
      return { prog, shaders: [v, f], sourceUniforms: uniforms, uniforms: uniforms.concat(["uCutCount", "uCutRegions", "uCutBounds", "uCutawayOpacity"]), u: {}, cutFrame: -1, cutCount: -1, cutOpacity: NaN, clipMinY: NaN, clipMaxY: NaN, objectClip: null, objectSlab: null, objectSlab2: null, projective: NaN, voxel: null, sway: 0, swing: 0, matrixGlyph: NaN, matrixCave: NaN, lineWidth: NaN, glass: 1, lightBeam: 0, lakeFlowEnabled: 0, lakeChargeRise: 0, matrixNone: false };
    };
    const finishProgram = (p) => {
      if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
        const logs = p.shaders.map((sh) => gl.getShaderInfoLog(sh)).filter(Boolean).join("\n");
        throw new Error(`Program link failed: ${gl.getProgramInfoLog(p.prog)} ${logs}`);
      }
      for (const sh of p.shaders) gl.deleteShader(sh);
      p.shaders = [];
      for (const name of p.uniforms) p.u[name] = gl.getUniformLocation(p.prog, name);
      // Every mesh is opaque but in the glass pass, which sets its own and puts this back.
      if (p.u.uGlass) {
        gl.useProgram(p.prog);
        gl.uniform1f(p.u.uGlass, 1);
        p.glass = 1;
      }
      if (p.u.uCanvasImage) {
        gl.useProgram(p.prog);
        gl.uniform1i(p.u.uCanvasImage, 6);
      }
      if (p.u.uCanvasPrevious) {
        gl.useProgram(p.prog);
        gl.uniform1i(p.u.uCanvasPrevious, 9);
      }
      // Active water samplers must never alias the shadow sampler's unit 0, even outside DSB.
      // Linking also runs after context restoration and for the optional rig programs.
      if (p.u.uDSBSurface || p.u.uDSBDepth) {
        gl.useProgram(p.prog);
        gl.uniform1i(p.u.uDSBSurface, 7);
        gl.uniform1i(p.u.uDSBDepth, 8);
      }
    };
    const destroyMirrorProgram = () => {
      const p = mirror.program;
      if (!p) return;
      for (const sh of p.shaders) gl.deleteShader(sh);
      gl.deleteProgram(p.prog);
      mirror.program = null;
      mirror.programReady = false;
      mirrorDebug.resources--;
    };
    const ensureMirrorProgram = () => {
      if (!mirror.program) {
        mirror.program = compile(MIRROR_VS, MIRROR_FS, ["uViewProj", "uReflectionViewProj", "uMirrorWorld", "uShard", "uReflection", "uReflectionScale", "uTint", "uPortal", "uReveal", "uRippleOnly", "uCrestTint", "uMatrixGlyphTex", "uRippleActive", "uRippleTime", "uRipples", "uBodyField", "uBodyBounds", "uBodyTexel", "uBodyContacts", "uBodyActive", "uBodyWaves", "uClipMaxY", "uGloss"]);
        mirrorDebug.resources++;
      }
      if (mirror.programReady) return true;
      if (mirror.program.failed) return false;
      if (parallel && !gl.getProgramParameter(mirror.program.prog, parallel.COMPLETION_STATUS_KHR)) return false;
      // Optional, as the rig programs are: a link failure costs the mirror, never the frame.
      try { finishProgram(mirror.program); }
      catch (err) { mirror.program.failed = err; return false; }
      mirror.programReady = true;
      return true;
    };
    const buildPrograms = () => {
      ready = false;
      failure = null;
      const matrixSampling = gl.getExtension("OES_shader_multisample_interpolation");
      const meshFragment = matrixSampling ? ORDINARY_MESH_FS.replace("#version 300 es", "#version 300 es\n#extension GL_OES_shader_multisample_interpolation : require\n#define MATRIX_SAMPLE_INTERPOLATION") : ORDINARY_MESH_FS;
      res.programs = {
        image: compile(IMAGE_VS, IMAGE_FS, ["uViewProj", "uRect", "uImage", "uReady", "uCutout", "uSoft", "uBlend", "uBright", "uDim", "uClipMaxY", "uPictureFog", "uPictureFogRange", "uPictureEye"]),
        mesh: compile(ORDINARY_MESH_VS, meshFragment, MESH_UNIFORMS),
        depth: compile(ORDINARY_MESH_VS, DEPTH_MESH_FS, MESH_UNIFORMS),
        plain: compile(ORDINARY_MESH_VS, meshFragment.replace("#version 300 es", "#version 300 es\n#define PLAIN"), MESH_UNIFORMS),
        foliageShadow: compile(FOLIAGE_SHADOW_VS, FOLIAGE_SHADOW_FS, MESH_UNIFORMS),
        shadow: compile(ORDINARY_SHADOW_VS, SHADOW_FS, ["uRigCount", "uRigPass", "uRigMatrices", "uRigVisibility", "uLightViewProj", "uClipMinY", "uClipMaxY", "uObjectClip"]),
        line: compile(LINE_VS, LINE_FS, ["uViewProj", "uViewport", "uWidth", "uClipMaxY", "uObjectClip"]),
        sky: compile(QUAD_VS, SKY_FS, ["uInvViewProj", "uHorizon", "uZenith", "uSun", "uSunDir", "uMoonDir", "uMoonSunDir", "uStarMatrix", "uStars", "uTime", "uHazeDrop", "uClouds", "uSea", "uSeaEye", "uSeaFog", "uSeaFogColor", "uFogVeil"]),
        blur: compile(QUAD_VS, BLUR_FS, ["uTex", "uDir"]),
        composite: compile(QUAD_VS, COMPOSITE_FS, ["uScene", "uBloom", "uBloomWide", "uBloomStrength", "uDepth", "uShaft", "uShaftColor"])
      };
      programs = res.programs;
      rigPrograms = null; rigProgramsReady = false; rigFailure = null;
      res.quadVao = gl.createVertexArray();
    };
    const prepareRigPrograms = () => {
      if (rigPrograms) return;
      rigProgramsRequested = true;
      const matrixSampling = gl.getExtension("OES_shader_multisample_interpolation");
      const fragment = matrixSampling ? MESH_FS.replace("#version 300 es", "#version 300 es\n#extension GL_OES_shader_multisample_interpolation : require\n#define MATRIX_SAMPLE_INTERPOLATION") : MESH_FS;
      rigPrograms = { ...res.programs,
        mesh: compile(MESH_VS, fragment, res.programs.mesh.sourceUniforms),
        shadow: compile(SHADOW_VS, SHADOW_FS, res.programs.shadow.sourceUniforms) };
    };
    const pollRigPrograms = () => {
      if (rigProgramsReady) return true;
      if (!rigPrograms || failure || rigFailure) return false;
      const mesh = rigPrograms.mesh, shadow = rigPrograms.shadow;
      if (parallel && (!gl.getProgramParameter(mesh.prog, parallel.COMPLETION_STATUS_KHR)
        || !gl.getProgramParameter(shadow.prog, parallel.COMPLETION_STATUS_KHR))) return false;
      // An optional rig link failure (GPU uniform pressure) costs only rig mode: the
      // renderer-wide failure state stays clean and the CPU path draws the same geometry.
      try { finishProgram(mesh); finishProgram(shadow); rigProgramsReady = true; }
      catch (err) { rigFailure = err; }
      return rigProgramsReady;
    };
    const createRendererRig = (nodes) => {
      const geometry = createRig(nodes);
      if (geometry) prepareRigPrograms();
      return geometry;
    };
    const pollPrograms = () => {
      if (ready || failure) return ready;
      const list = Object.values(res.programs);
      if (parallel && !list.every((p) => gl.getProgramParameter(p.prog, parallel.COMPLETION_STATUS_KHR))) return false;
      try {
        for (const p of list) finishProgram(p);
        ready = true;
      } catch (err) {
        failure = err;
      }
      return ready;
    };
    const createTexture = (w, h, internal, filter) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const buildMatrixTexture = () => {
      const width = 48, height = 7, data = new Uint8Array(width * height);
      for (let glyph = 0; glyph < MATRIX_MASKS.length; glyph++) {
        const mask = MATRIX_MASKS[glyph];
        for (let bit = 0; bit < 24; bit++) {
          if (!((mask >> bit) & 1)) continue;
          const x = glyph * 6 + 1 + (bit & 3), y = 5 - (bit >> 2);
          data[y * width + x] = 255;
        }
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, width, height);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      res.matrixTexture = tex;
    };
    const bindMatrixTexture = (program) => {
      // Unit 3 carries only this texture and the uniform only ever says 3, so one bind lasts each program as long
      // as the texture itself: a context restore rebuilds the texture, and the rebuilt programs carry no cache.
      if (program.matrixTex === res.matrixTexture) return;
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
      gl.uniform1i(program.u.uMatrixGlyphTex, 3);
      gl.activeTexture(gl.TEXTURE0);
      program.matrixTex = res.matrixTexture;
    };
    const createRenderbuffer = (w, h, internal, samples) => {
      const rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      if (samples > 0) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, w, h);
      else gl.renderbufferStorage(gl.RENDERBUFFER, internal, w, h);
      return rb;
    };
    const destroyMirrorTarget = () => {
      if (!mirror.fb) return;
      gl.deleteTexture(mirror.tex);
      gl.deleteRenderbuffer(mirror.depth);
      gl.deleteFramebuffer(mirror.fb);
      mirror.captureValid = mirrorDebug.captureValid = false;
      mirrorDebug.resources -= 3;
      mirror.fb = mirror.tex = mirror.depth = null;
      mirror.width = mirror.height = mirror.renderWidth = mirror.renderHeight = 0;
      mirrorDebug.width = mirrorDebug.height = mirrorDebug.textureWidth = mirrorDebug.textureHeight = mirrorDebug.samples = 0;
    };
    const releaseFeedPrevious = t => {
      if (!t.previousTex) return;
      if (canvasPreviousTexture === t.previousTex) canvasPreviousTexture = null;
      gl.deleteTexture(t.previousTex); t.previousTex = null; mirrorDebug.resources--;
    };
    const destroyReflector = (geometry) => {
      const t = reflectorTargets.get(geometry);
      if (!t) return;
      releaseFeedPrevious(t);
      if (t.fb) {
        gl.deleteTexture(t.tex);
        gl.deleteRenderbuffer(t.depth);
        gl.deleteFramebuffer(t.fb);
        mirrorDebug.resources -= 3;
      }
      reflectorTargets.delete(geometry);
    };
    const reflectorTarget = (geometry) => {
      let t = reflectorTargets.get(geometry);
      if (!t) reflectorTargets.set(geometry, t = { fb: null, tex: null, depth: null, size: 0, renderWidth: 0, renderHeight: 0, viewProj: new Float32Array(16), valid: false, area: 0, record: null, at: 0, revision: -1 });
      return t;
    };
    // Reflectors use the tier's square mirror size; camera screens use a fixed rectangular target.
    const ensureReflectorTarget = (t) => {
      const size = t.fixedWidth || (t.record?.geometry.gloss ? Math.ceil(settings.mirror * GLOSS_CAPTURE.size) : settings.mirror);
      const targetHeight = t.fixedHeight || size;
      if (t.fb && t.size === size && !t.refreshContent) return;
      t.refreshContent = false;
      if (t.fb) {
        releaseFeedPrevious(t);
        if (t.blendResize && t.valid) {
          t.previousTex = t.tex; t.previousAt = cameraFeedBlendClock;
          mirrorDebug.resources++;
        } else gl.deleteTexture(t.tex);
        gl.deleteRenderbuffer(t.depth);
        gl.deleteFramebuffer(t.fb);
        mirrorDebug.resources -= 3;
      }
      t.tex = createTexture(size, targetHeight, gl.RGBA8, gl.LINEAR);
      t.depth = createRenderbuffer(size, targetHeight, gl.DEPTH_COMPONENT24, 0);
      t.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      mirrorDebug.resources += 3;
      t.size = size;
      t.valid = false;
    };
    const destroyEnvironment = () => {
      if (!environment.fb) return;
      gl.deleteTexture(environment.tex);
      gl.deleteRenderbuffer(environment.depth);
      gl.deleteFramebuffer(environment.fb);
      environment.fb = environment.tex = environment.depth = null;
      environment.size = environment.valid = environment.next = environment.frame = 0;
      mirrorDebug.environmentFaces = mirrorDebug.environmentSize = mirrorDebug.environmentResources = 0;
      mirrorDebug.resources -= 3;
    };
    const ensureEnvironment = (clear) => {
      if (environment.size === settings.environment) return;
      destroyEnvironment();
      const size = environment.size = settings.environment;
      environment.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, environment.tex);
      for (let face = 0; face < 6; face++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      environment.depth = createRenderbuffer(size, size, gl.DEPTH_COMPONENT24, 0);
      environment.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, environment.fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, environment.depth);
      gl.drawBuffers(DRAW_COLOR);
      gl.clearColor(clear[0], clear[1], clear[2], 1);
      for (let face = 0; face < 6; face++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, environment.tex, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      mirrorDebug.resources += 3;
      mirrorDebug.environmentResources = 3;
      mirrorDebug.environmentSize = size;
      mirrorDebug.allocationCount++;
    };
    // One square allocation survives camera motion and viewport resizes. Each
    // capture uses only the mirror's current projected footprint inside it.
    const ensureMirrorTarget = () => {
      const cap = settings.mirror;
      const w = cap, h = cap;
      if (mirror.fb && mirror.width === w && mirror.height === h) return;
      // Camera preparation already chose this frame's viewport. Replacing
      // the backing texture must not erase it before the capture is drawn.
      const renderWidth = mirror.renderWidth, renderHeight = mirror.renderHeight;
      destroyMirrorTarget();
      mirror.renderWidth = mirrorDebug.width = renderWidth;
      mirror.renderHeight = mirrorDebug.height = renderHeight;
      mirror.tex = createTexture(w, h, gl.RGBA8, gl.LINEAR);
      mirror.depth = createRenderbuffer(w, h, gl.DEPTH_COMPONENT24, 0);
      mirror.fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror.tex, 0);
      mirrorDebug.resources += 3;
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirror.depth);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      mirror.width = mirrorDebug.textureWidth = w;
      mirror.height = mirrorDebug.textureHeight = h;
      mirrorDebug.samples = 0;
      mirrorDebug.allocationCount++;
    };
    const destroyMirror = () => {
      destroyEnvironment();
      if (environment.program) {
        for (const shader of environment.program.shaders) gl.deleteShader(shader);
        gl.deleteProgram(environment.program.prog);
        environment.program = null;
        environment.ready = false;
        mirrorDebug.resources--;
      }
      destroyMirrorTarget();
      destroyMirrorProgram();
      if (mirror.bodyTex) {
        gl.deleteTexture(mirror.bodyTex);
        mirrorDebug.resources--;
      }
      mirror.bodyTex = mirror.bodyState = null;
      mirror.bodyVersion = -1;
      if (mirror.query) gl.deleteQuery(mirror.query);
      mirror.query = null;
      mirror.queryPending = mirror.occluded = false;
      mirror.node = mirror.record = mirror.geometry = null;
      mirror.portal = mirror.frontFacing = mirror.walkThrough = false;
      mirrorDebug.active = false;
      mirrorDebug.portal = false;
      mirrorDebug.surfaceDrawn = false;
      mirrorDebug.captureExcluded = false;
      mirrorDebug.reflectionOnlyCount = 0;
      mirrorDebug.ripples = 0;
      mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
      mirror.shards = mirrorDebug.shardsDrawn = 0;
    };
    const forgetMirror = () => {
      canvasPreviousTexture = null;
      environment.program = null;
      environment.ready = false;
      environment.fb = environment.tex = environment.depth = null;
      environment.size = environment.valid = environment.next = environment.frame = 0;
      mirrorDebug.environmentFaces = mirrorDebug.environmentSize = mirrorDebug.environmentResources = 0;
      mirror.node = mirror.record = mirror.geometry = mirror.program = mirror.fb = mirror.tex = mirror.depth = mirror.bodyTex = mirror.bodyState = mirror.query = null;
      reflectorTargets.clear();
      mirror.bodyVersion = -1;
      mirror.programReady = mirror.queryPending = mirror.occluded = false;
      mirror.width = mirror.height = mirror.renderWidth = mirror.renderHeight = 0;
      mirrorDebug.width = mirrorDebug.height = mirrorDebug.textureWidth = mirrorDebug.textureHeight = mirrorDebug.samples = 0;
      mirror.portal = mirror.frontFacing = mirror.walkThrough = mirror.captureValid = false;
      mirrorDebug.active = false;
      mirrorDebug.portal = mirrorDebug.captureValid = false;
      mirrorDebug.surfaceDrawn = false;
      mirrorDebug.captureExcluded = false;
      mirrorDebug.reflectionOnlyCount = 0;
      mirrorDebug.ripples = 0;
      mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
      mirrorDebug.resources = 0;
      mirror.shards = mirrorDebug.shardsDrawn = 0;
    };
    const destroyFbo = () => {
      const f = res.fbo;
      if (!f) return;
      for (const t of f.textures) gl.deleteTexture(t);
      for (const r of f.renderbuffers) gl.deleteRenderbuffer(r);
      for (const b of f.framebuffers) gl.deleteFramebuffer(b);
      res.fbo = null;
    };
    const buildFbo = () => {
      const samples = Math.min(settings.msaa, maxSamples);
      const previous = res.fbo;
      if (previous && previous.width === pw && previous.height === ph && previous.samples === samples &&
          previous.bloom === settings.bloom && previous.shafts === settings.shafts) return;
      destroyFbo();
      const f = { textures: [], renderbuffers: [], framebuffers: [], samples,
        width: pw, height: ph, bloom: settings.bloom, shafts: settings.shafts };
      f.color = createTexture(pw, ph, gl.RGBA8, gl.LINEAR);
      f.bright = createTexture(pw, ph, gl.RGBA8, gl.LINEAR);
      f.textures.push(f.color, f.bright);
      f.resolve = gl.createFramebuffer();
      f.framebuffers.push(f.resolve);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.resolve);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, f.bright, 0);
      if (samples > 0) {
        f.scene = gl.createFramebuffer();
        f.framebuffers.push(f.scene);
        gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene);
        const c0 = createRenderbuffer(pw, ph, gl.RGBA8, samples);
        const c1 = createRenderbuffer(pw, ph, gl.RGBA8, samples);
        const d = createRenderbuffer(pw, ph, gl.DEPTH_COMPONENT24, samples);
        f.renderbuffers.push(c0, c1, d);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.RENDERBUFFER, c1);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
        if (settings.shafts) {
          // Sun shafts read a single-sample copy of the depth, blitted after the scene resolves.
          f.depth = createTexture(pw, ph, gl.DEPTH_COMPONENT24, gl.NEAREST);
          f.depthFb = gl.createFramebuffer();
          f.textures.push(f.depth);
          f.framebuffers.push(f.depthFb);
          gl.bindFramebuffer(gl.FRAMEBUFFER, f.depthFb);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, f.depth, 0);
          gl.drawBuffers([gl.NONE]);
        }
      } else {
        f.scene = f.resolve;
        f.depth = createTexture(pw, ph, gl.DEPTH_COMPONENT24, gl.NEAREST);
        f.textures.push(f.depth);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, f.depth, 0);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene);
      gl.drawBuffers(DRAW_BOTH);
      const bw = Math.max(1, pw >> 2), bh = Math.max(1, ph >> 2);
      f.bloomW = bw;
      f.bloomH = bh;
      f.ping = [];
      for (let i = 0; i < 2; i++) {
        const tex = createTexture(bw, bh, gl.RGBA8, gl.LINEAR);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        f.textures.push(tex);
        f.framebuffers.push(fb);
        f.ping.push({ tex, fb });
      }
      const target = (w, h, internal) => {
        const tex = createTexture(w, h, internal, gl.LINEAR);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        f.textures.push(tex);
        f.framebuffers.push(fb);
        return { tex, fb };
      };
      // The wide bloom level at an eighth of the frame gives lamps the broad halo the quarter level cannot.
      f.wideW = Math.max(1, bw >> 1);
      f.wideH = Math.max(1, bh >> 1);
      f.wide = settings.bloom ? [target(f.wideW, f.wideH, gl.RGBA8), target(f.wideW, f.wideH, gl.RGBA8)] : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      res.fbo = f;
    };
    const destroyShadow = () => {
      const s = res.shadow;
      if (!s) return;
      gl.deleteTexture(s.tex);
      gl.deleteFramebuffer(s.fb);
      gl.deleteTexture(s.staticTex);
      gl.deleteFramebuffer(s.staticFb);
      res.shadow = null;
    };
    const buildShadow = () => {
      destroyShadow();
      const size = settings.shadow;
      const target = () => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        return { tex, fb };
      };
      const work = target(), baked = target();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      res.shadow = { tex: work.tex, fb: work.fb, staticTex: baked.tex, staticFb: baked.fb, size };
      shadowStaticValid = false;
    };
    const destroyInstanceStream = () => {
      if (instanceStream.buffer) gl.deleteBuffer(instanceStream.buffer);
      instanceStream.buffer = instanceStream.data = null;
      instanceStream.capacity = instanceStream.bytes = instanceStream.end = 0;
      instanceStream.layout++;
      instanceStream.trimFrame = instanceStream.trimSince = -1;
    };
    const deleteRecord = (rec) => {
      if (rec.active) {
        const index = activeRecords.indexOf(rec);
        if (index >= 0) activeRecords.splice(index, 1);
        rec.active = false;
      }
      if (rec.mesh) {
        gl.deleteVertexArray(rec.mesh.vao);
        gl.deleteBuffer(rec.mesh.vbo);
        if (rec.mesh.ebo) gl.deleteBuffer(rec.mesh.ebo);
      }
      if (rec.line) {
        gl.deleteVertexArray(rec.line.vao);
        gl.deleteBuffer(rec.line.vbo);
      }
      gl.deleteBuffer(rec.ibo);
      if (rec.imageTexture) { gl.deleteTexture(rec.imageTexture); imageTextures--; rec.imageTexture = null; }
      if (rec.glazingTexture) { gl.deleteTexture(rec.glazingTexture); imageTextures--; }
      rec.imageElement = null; rec.imageBlocked = null;
      if (rec.rippleBodyTexture) { gl.deleteTexture(rec.rippleBodyTexture); rippleBodyTextures--; rec.rippleBodyTexture = null; }
      rec.rippleBodyState = null;
      rec.nodes.length = 0;
      rec.batch = null;
      rec.data = rec.instanceBuffer = null;
    };
    const destroyRecords = () => {
      for (const rec of records.values()) deleteRecord(rec);
      records.clear();
      activeRecords.length = 0;
      clearPassRecords();
      destroyInstanceStream();
    };
    const bindInstanceAttribs = (ibo, first = 0, setup = true) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      for (let i = 0; i < 5; i++) {
        const loc = 3 + i;
        if (setup) gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, INSTANCE_FLOATS * 4, first * INSTANCE_FLOATS * 4 + i * 16);
        if (setup) gl.vertexAttribDivisor(loc, 1);
      }
    };
    const bindRecordInstances = (rec, buffer, first = 0) => {
      if (rec.instanceBuffer === buffer && rec.instanceFirst === first) return;
      if (rec.mesh) { gl.bindVertexArray(rec.mesh.vao); bindInstanceAttribs(buffer, first, false); }
      if (rec.line) { gl.bindVertexArray(rec.line.vao); bindInstanceAttribs(buffer, first, false); }
      gl.bindVertexArray(null);
      rec.instanceBuffer = buffer;
      rec.instanceFirst = first;
    };
    const flushInstanceStream = () => {
      const stream = instanceStream, minimum = INSTANCE_FLOATS * 256;
      let need = 0, total = 0, extra = 0;
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (!rec.streaming) continue;
        total += rec.count * INSTANCE_FLOATS;
        if (rec.streamLayout !== stream.layout || rec.streamSlots < rec.count) extra += rec.count * INSTANCE_FLOATS;
        if (rec.streamFrame !== shadowFrame) need += rec.count * INSTANCE_FLOATS;
      }
      let trim = false;
      if (stream.trimFrame !== shadowFrame) {
        stream.trimFrame = shadowFrame;
        // Count the whole live stream, including world-pose batches already flushed before beforeView.
        // A sustained fourfold gap releases startup peaks; empty scene transitions do not churn storage.
        if (total > 0 && stream.capacity > minimum && total < stream.capacity / 4) {
          const now = performance.now();
          if (stream.trimSince < 0) stream.trimSince = now;
          else trim = now - stream.trimSince >= 4000;
        } else stream.trimSince = -1;
      }
      if (!need && !trim) return;
      // Keep a record's VAO pointing at its slot as neighbours appear, grow or settle.
      // Repack once unused slots would cost more than a quarter of the live upload.
      let span = stream.end + extra;
      if (span > total * 1.25 || trim) {
        stream.layout++;
        stream.end = 0;
        span = total;
      }
      if (stream.capacity < span || trim) {
        stream.capacity = trim ? Math.max(minimum, Math.ceil(span * 1.25 / INSTANCE_FLOATS) * INSTANCE_FLOATS) : Math.max(span, stream.capacity * 2, minimum);
        stream.trimSince = -1;
        stream.data = new Float32Array(stream.capacity);
        if (!stream.buffer) stream.buffer = gl.createBuffer();
      }
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (!rec.streaming) continue;
        const count = rec.count * INSTANCE_FLOATS, source = rec.batch ? rec.batch.instanceData : rec.data;
        if (rec.streamLayout !== stream.layout || rec.streamSlots < rec.count) {
          rec.streamLayout = stream.layout;
          rec.streamSlots = rec.count;
          rec.streamFirst = stream.end / INSTANCE_FLOATS;
          stream.end += count;
        }
        const offset = rec.streamFirst * INSTANCE_FLOATS;
        // Borrow batch storage only during this copy; no alias survives a frame or overwrites the caller's array.
        // Copy only live floats without allocating a subarray view for every record.
        for (let k = 0; k < count; k++) stream.data[offset + k] = source[k];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, stream.buffer);
      // bufferData with a live source span replaces storage in one call. A second pose
      // includes unchanged streaming records too: their VAOs must see the complete new store.
      gl.bufferData(gl.ARRAY_BUFFER, stream.data, gl.STREAM_DRAW, 0, span);
      stream.bytes = span * 4;
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (!rec.streaming) continue;
        const first = rec.streamFirst;
        rec.streamFrame = shadowFrame;
        if (shadowFrame - rec.instanceChanged >= SHADOW_SETTLE) {
          // Settled records leave the stream. Copy its fresh span on the GPU, including after an inactive visit;
          // no CPU upload per record and no dependency on an older ring region still holding its contents.
          if (!rec.batch && rec.capacity < rec.data.length) {
            gl.bindBuffer(gl.ARRAY_BUFFER, rec.ibo);
            gl.bufferData(gl.ARRAY_BUFFER, rec.data.length * 4, gl.DYNAMIC_DRAW);
            rec.capacity = rec.data.length;
          }
          gl.bindBuffer(gl.COPY_READ_BUFFER, stream.buffer);
          gl.bindBuffer(gl.COPY_WRITE_BUFFER, rec.ibo);
          gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, first * INSTANCE_FLOATS * 4, 0, rec.count * INSTANCE_FLOATS * 4);
          rec.streaming = false;
          bindRecordInstances(rec, rec.ibo);
        } else bindRecordInstances(rec, stream.buffer, first);
      }
    };
    // `layout` holds [location, size, type, normalized, byte offset] for each attribute of a `stride`-byte vertex. With
    // `indices` the part is drawn through them, and its `count` and every range drawn from it count indices.
    const makePart = (data, stride, layout, ibo, indices = null) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (const [loc, size, type, normalized, offset] of layout) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, type, normalized, stride, offset);
      }
      bindInstanceAttribs(ibo);
      let ebo = null;
      if (indices) {
        ebo = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      }
      gl.bindVertexArray(null);
      return { vao, vbo, ebo, index: indices ? (indices.BYTES_PER_ELEMENT === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT) : 0,
        indexSize: indices ? indices.BYTES_PER_ELEMENT : 0, count: indices ? indices.length : data.byteLength / stride };
    };
    // Triangles `first` to `first + count` (in corners) of a part, `instances` times.
    const drawPart = (part, first, count, instances) => {
      countDraw(count, instances);
      if (part.index) gl.drawElementsInstanced(gl.TRIANGLES, count, part.index, first * part.indexSize, instances);
      else gl.drawArraysInstanced(gl.TRIANGLES, first, count, instances);
    };
    // Indices for `vertices` corners, reserving the type's maximum index for WebGL 2 primitive restart.
    const indexArray = (vertices, length) => vertices <= 65535 ? new Uint16Array(length) : new Uint32Array(length);
    // A packed mesh vertex (MESH_WORDS), and an extra float attribute after it: [location, size].
    const meshLayout = (extra) => {
      const layout = [[0, 3, gl.FLOAT, false, 0], [1, 4, gl.INT_2_10_10_10_REV, true, 12], [2, 4, gl.UNSIGNED_BYTE, true, 16], [10, 1, gl.FLOAT, false, 20]];
      if (extra) layout.push([extra[0], extra[1], gl.FLOAT, false, MESH_WORDS * 4]);
      return layout;
    };
    const buildMeshPart = (geometry, ibo, dataOnly = false) => {
      const { verts, faces } = geometry;
      const cursor = geometry.compactGeometry ? BL.compactGeometry.createCursor(geometry) : null;
      const readFace = index => cursor ? BL.compactGeometry.readFace(geometry, index, cursor) : faces[index];
      let triCount = 0, corners = 0;
      for (let index = 0; index < faces.length; index++) {
        const f = readFace(index);
        if (f.i.length > 2) { triCount += f.i.length - 2; corners += f.i.length; }
      }
      if (!triCount) return null;
      const source = geometry.mirrorSource, stride = source ? MESH_WORDS + 3 : MESH_WORDS;
      // A voxel geometry names its grid; a face whose corners all sit on it gets block detail, flagged by a doubled
      // normal. Faces moved off the grid after the build (a shift, a scale, a merged prop) simply go without.
      const voxel = geometry.voxel || null;
      const onGrid = (idx) => {
        for (let a = 0; a < 3; a++) {
          const t = (verts[idx * 3 + a] - voxel[1 + a]) / voxel[0];
          if (Math.abs(t - Math.round(t)) > 1e-3) return false;
        }
        return true;
      };
      let gridded = 0;
      // A face's corners are written once and its triangles fan out of them through the indices.
      const out = new ArrayBuffer(corners * stride * 4), words = new Uint32Array(out), floats = new Float32Array(out), bytes = new Uint8ClampedArray(out);
      const indices = indexArray(corners, triCount * 3);
      let n = 0;
      // A `smooth` geometry shades with vertex normals: each face's area-weighted Newell normal summed into the
      // vertices it uses, once at upload (cartoon foliage reads as soft round clumps, not facets).
      const smooth = geometry.smooth ? new Float32Array(verts.length) : null;
      // `normals` (one per vertex, all zeros for "not set") wins over both: foliage cards light as one soft mass by
      // taking the direction out of their canopy instead of their own facing.
      const given = geometry.normals || null;
      if (smooth) for (let index = 0; index < faces.length; index++) {
        const f = readFace(index);
        let nx = 0, ny = 0, nz = 0;
        for (let k = 0, m = f.i.length; k < m; k++) {
          const a = f.i[k] * 3, b = f.i[(k + 1) % m] * 3;
          nx += (verts[a + 1] - verts[b + 1]) * (verts[a + 2] + verts[b + 2]);
          ny += (verts[a + 2] - verts[b + 2]) * (verts[a] + verts[b]);
          nz += (verts[a] - verts[b]) * (verts[a + 1] + verts[b + 1]);
        }
        for (let k = 0; k < f.i.length; k++) { const idx = f.i[k]; smooth[idx * 3] += nx; smooth[idx * 3 + 1] += ny; smooth[idx * 3 + 2] += nz; }
      }
      let o = 0;
      // A `dynamic` geometry (smooth, plain faces) rewrites its vertices in place, bumping `revision`: each corner's vertex
      // is kept so `refreshDynamic` can write new positions and vertex normals into the same buffer.
      const dynamic = !dataOnly && geometry.dynamic === true;
      if (dynamic && (!smooth || source)) throw new Error("A dynamic geometry must be smooth, with no mirror source");
      const cornerOf = dynamic ? new Int32Array(corners) : null;
      const put = (idx, nx, ny, nz, c, e) => {
        const b = idx * 3;
        if (cornerOf) cornerOf[o / stride] = idx;
        floats[o] = verts[b];
        floats[o + 1] = verts[b + 1];
        floats[o + 2] = verts[b + 2];
        if (given && (given[b] || given[b + 1] || given[b + 2])) {
          nx = given[b]; ny = given[b + 1]; nz = given[b + 2];
        } else if (smooth) {
          const l = Math.hypot(smooth[b], smooth[b + 1], smooth[b + 2]) || 1;
          nx = smooth[b] / l; ny = smooth[b + 1] / l; nz = smooth[b + 2] / l;
        }
        const length = Math.hypot(nx, ny, nz), unit = length ? 511 / length : 0;
        words[o + 3] = (Math.round(nx * unit) & 1023) | (Math.round(ny * unit) & 1023) << 10 | (Math.round(nz * unit) & 1023) << 20;
        const at = (o + 4) * 4;
        bytes[at] = c[0];
        bytes[at + 1] = c[1];
        bytes[at + 2] = c[2];
        bytes[at + 3] = length * 32;
        floats[o + 5] = e;
        if (source) { floats[o + 6] = source[b]; floats[o + 7] = source[b + 1]; floats[o + 8] = source[b + 2]; }
        o += stride;
      };
      const writeFace = (f) => {
        // Newell's method, stable when leading vertices coincide.
        let nx = 0, ny = 0, nz = 0;
        for (let k = 0, m = f.i.length; k < m; k++) {
          const a = f.i[k] * 3, b = f.i[(k + 1) % m] * 3;
          nx += (verts[a + 1] - verts[b + 1]) * (verts[a + 2] + verts[b + 2]);
          ny += (verts[a + 2] - verts[b + 2]) * (verts[a] + verts[b]);
          nz += (verts[a] - verts[b]) * (verts[a + 1] + verts[b + 1]);
        }
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        // Water, lava, roads and transparent lake water: three, four, five and six times over.
        const surface = f.water === "codefall" ? 7.5 : f.water === "moonlit" ? 8 : f.water === "aegean" ? 7 : f.lake ? 6 : f.water === "lava" ? 4 : f.water ? 3 : f.road ? 5 : 0;
        if (surface) {
          nx *= surface;
          ny *= surface;
          nz *= surface;
        } else if (voxel && f.i.every(onGrid)) {
          nx *= 2;
          ny *= 2;
          nz *= 2;
          gridded++;
        }
        const emissive = f.emissive || 0;
        const e = f.matrixCave || f.matrixLocalGlyphSurface || f.matrixWorldGlyphSurface || f.matrixPermanentFallback ? -1 - (f.matrixCave || 0) * 2 - (f.matrixWorldGlyphSurface ? 32 : 0) - (f.matrixPermanentFallback ? 64 : 0) - emissive : emissive;
        if (f.i.length < 3) return;
        const first = o / stride;
        // The mirror program reads this material slot as a reflection weight on glossy sheets.
        const material = geometry.gloss ? (f.glossScale ?? 1) : e;
        for (const idx of f.i) put(idx, nx, ny, nz, f.color, material);
        for (let k = 1; k < f.i.length - 1; k++) {
          indices[n++] = first;
          indices[n++] = first + k;
          indices[n++] = first + k + 1;
        }
      };
      // Faces the plain shader variant can draw (no special water, no Matrix cave or glyph tags) lead, so a camera
      // pass draws that range through it and the rest through the full shader. Blended meshes keep their face order.
      const special = (f) => f.water || f.lake || f.matrixCave || f.matrixLocalGlyphSurface || f.matrixWorldGlyphSurface || f.matrixPermanentFallback;
      let plainCount = 0, plainGlass = !!geometry.glass;
      if (dataOnly || geometry.glass || geometry.glassOpacity || geometry.matrixGlyph || geometry.matrixRevealBacking) {
        for (let index = 0; index < faces.length; index++) { const f = readFace(index); if (plainGlass && special(f)) plainGlass = false; writeFace(f); }
      } else {
        for (let index = 0; index < faces.length; index++) { const f = readFace(index); if (!special(f)) writeFace(f); }
        plainCount = n;
        for (let index = 0; index < faces.length; index++) { const f = readFace(index); if (special(f)) writeFace(f); }
      }
      if (dataOnly) return { data: words, indices, voxel: gridded ? voxel : null };
      const part = makePart(out, stride * 4, meshLayout(source ? [9, 3] : null), ibo, indices);
      part.voxel = gridded ? voxel : null;
      part.plainCount = plainCount;
      // Glass with no such face: the plain variant can shade it too, whole and in its own order (`drawGlass`).
      part.plainGlass = plainGlass;
      if (dynamic) part.dynamic = { floats, words, cornerOf, smooth, stride, revision: geometry.revision };
      return part;
    };
    // A dynamic geometry whose `revision` moved: its positions and vertex normals rewritten into its buffer, nothing allocated.
    const refreshDynamic = (rec) => {
      const part = rec.mesh, dyn = part && part.dynamic, geometry = rec.geometry;
      if (!dyn || dyn.revision === geometry.revision) return;
      dyn.revision = geometry.revision;
      const verts = geometry.verts, faces = geometry.faces, smooth = dyn.smooth, floats = dyn.floats, words = dyn.words, cornerOf = dyn.cornerOf, stride = dyn.stride;
      smooth.fill(0);
      for (let index = 0; index < faces.length; index++) {
        const f = faces[index].i;
        let nx = 0, ny = 0, nz = 0;
        for (let k = 0, m = f.length; k < m; k++) {
          const a = f[k] * 3, b = f[(k + 1) % m] * 3;
          nx += (verts[a + 1] - verts[b + 1]) * (verts[a + 2] + verts[b + 2]);
          ny += (verts[a + 2] - verts[b + 2]) * (verts[a] + verts[b]);
          nz += (verts[a] - verts[b]) * (verts[a + 1] + verts[b + 1]);
        }
        for (let k = 0; k < f.length; k++) { const idx = f[k] * 3; smooth[idx] += nx; smooth[idx + 1] += ny; smooth[idx + 2] += nz; }
      }
      for (let c = 0, o = 0; c < cornerOf.length; c++, o += stride) {
        const b = cornerOf[c] * 3;
        floats[o] = verts[b]; floats[o + 1] = verts[b + 1]; floats[o + 2] = verts[b + 2];
        const l = Math.hypot(smooth[b], smooth[b + 1], smooth[b + 2]) || 1, unit = 511 / l;
        words[o + 3] = (Math.round(smooth[b] * unit) & 1023) | (Math.round(smooth[b + 1] * unit) & 1023) << 10 | (Math.round(smooth[b + 2] * unit) & 1023) << 20;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, part.vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, floats);
      rec.shadowChanged = shadowFrame;
    };
    const buildRigPart = (rig, ibo) => {
      const parts = rig.sources.map(geometry => buildMeshPart(geometry, ibo, true));
      let vertices = 0, count = 0;
      for (const part of parts) if (part) { vertices += part.data.length / MESH_WORDS; count += part.indices.length; }
      const data = new ArrayBuffer(vertices * (MESH_WORDS + 1) * 4), words = new Uint32Array(data), floats = new Float32Array(data);
      const indices = indexArray(vertices, count);
      let offset = 0, n = 0;
      for (let joint = 0; joint < parts.length; joint++) {
        const part = parts[joint];
        if (!part) continue;
        if (part.voxel) rig.voxels.set(part.voxel, joint * 4);
        const base = offset / (MESH_WORDS + 1);
        for (const index of part.indices) indices[n++] = base + index;
        for (let i = 0; i < part.data.length; i += MESH_WORDS) {
          for (let k = 0; k < MESH_WORDS; k++) words[offset++] = part.data[i + k];
          floats[offset++] = joint;
        }
      }
      return makePart(data, (MESH_WORDS + 1) * 4, meshLayout([8, 1]), ibo, indices);
    };
    const LINE_CORNERS = [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]];
    const buildLinePart = (geometry, ibo) => {
      const { verts, lines } = geometry;
      if (!lines || !lines.length) return null;
      const out = new Float32Array(lines.length * 6 * LINE_STRIDE);
      let o = 0;
      for (const l of lines) {
        const a = l.i[0] * 3, b = l.i[1] * 3;
        for (const [end, side] of LINE_CORNERS) {
          out[o++] = verts[a];
          out[o++] = verts[a + 1];
          out[o++] = verts[a + 2];
          out[o++] = verts[b];
          out[o++] = verts[b + 1];
          out[o++] = verts[b + 2];
          out[o++] = end;
          out[o++] = side;
          out[o++] = l.color[0] / 255;
          out[o++] = l.color[1] / 255;
          out[o++] = l.color[2] / 255;
          out[o++] = l.emissive || 0;
        }
      }
      const part = makePart(out, LINE_STRIDE * 4, [[0, 3, gl.FLOAT, false, 0], [1, 3, gl.FLOAT, false, 12], [2, 2, gl.FLOAT, false, 24], [8, 4, gl.FLOAT, false, 32]], ibo);
      part.width = geometry.lineWidth || 1.5;
      return part;
    };
    const recordFor = (geometry) => {
      let rec = records.get(geometry);
      if (!rec) {
        const ibo = gl.createBuffer();
        rec = { geometry, ibo, instanceBuffer: ibo, instanceFirst: 0, instanceChanged: 0, instanceCount: 0, streaming: false, streamFirst: 0, streamFrame: -1, streamSlots: 0, streamLayout: 0, capacity: 0, mesh: geometry.meshRig ? buildRigPart(geometry.meshRig, ibo) : buildMeshPart(geometry, ibo), line: buildLinePart(geometry, ibo), nodes: [], spheres: new Float64Array(4), count: 0, viewCount: 0, drawCount: 0, cameraHiddenCount: 0, active: false, data: null, batch: null, batchVersion: -1, lightVisible: true, mirrorVisible: true, living: false, imageTexture: null, rippleBodyTexture: null, rippleBodyState: null, rippleBodyVersion: -1, shadowChanged: 0, shadowSettle: SHADOW_SETTLE, shadowCount: -1, shadowClip: NaN, shadowStatic: false, shadowBake: -1 };
        records.set(geometry, rec);
      }
      return rec;
    };
    // Gribb-Hartmann planes of a column-major view-projection: left, right, bottom, top, near, far.
    const extractFrustum = (m, planes = FRUSTUM) => {
      for (let i = 0; i < 6; i++) {
        const row = i >> 1, sign = i & 1 ? -1 : 1, o = i * 4;
        const a = m[3] + sign * m[row], b = m[7] + sign * m[4 + row], c = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row];
        const len = Math.hypot(a, b, c) || 1;
        planes[o] = a / len;
        planes[o + 1] = b / len;
        planes[o + 2] = c / len;
        planes[o + 3] = d / len;
      }
    };
    const sphereInFrustum = (x, y, z, r, planes = FRUSTUM) => {
      for (let i = 0; i < 24; i += 4) {
        if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) return false;
      }
      return true;
    };
    // A light contributes only inside its radius. Compact the tier's chosen lights for
    // each camera independently: a lamp behind the visitor can still light the mirror.
    const viewLights = new Float32Array(POINT_LIGHT_CAPACITY * 8);
    const lightsInView = (source, count, planes) => {
      let next = 0;
      for (let i = 0; i < count * 8; i += 8) {
        if (!sphereInFrustum(source[i], source[i+1], source[i+2], source[i+3] + CULL_MARGIN, planes)) continue;
        for (let k = 0; k < 8; k++) viewLights[next++] = source[i+k];
      }
      return next / 8;
    };
    // Camera, shadow and mirror passes test the same world sphere: collect computes it once into the record's
    // `spheres` (x, y, z, r at four times the node's slot, moved with it). Never onto the node: a float field read
    // or written on the graph's many node shapes boxes a new number every time.
    const writeCullSphere = (node, out, o) => {
      const b = boundsOf(node.geometry), w = node.world;
      mat4.transformPoint(CENTER, w, b.center[0], b.center[1], b.center[2]);
      const scale = Math.max(w[0] * w[0] + w[1] * w[1] + w[2] * w[2], w[4] * w[4] + w[5] * w[5] + w[6] * w[6], w[8] * w[8] + w[9] * w[9] + w[10] * w[10]);
      out[o] = CENTER[0];
      out[o + 1] = CENTER[1] + (node.matrixCloud ? Math.min(0, cutawayCloudY - w[13]) * cutawayCloudMix : 0);
      out[o + 2] = CENTER[2];
      out[o + 3] = b.radius * Math.sqrt(scale) + CULL_MARGIN + (node.geometry.lakeWaves ? 0.18 : 0);
    };
    const writeRigCullSphere = (node, out, o) => {
      const rig = node.geometry.meshRig;
      if (!rig) { writeCullSphere(node, out, o); return; }
      let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let j = 0; j < rig.nodes.length; j++) {
        const joint = rig.nodes[j];
        const b = boundsOf(joint.geometry), w = joint.world;
        mat4.transformPoint(CENTER, w, b.center[0], b.center[1], b.center[2]);
        const scale = Math.sqrt(Math.max(w[0] * w[0] + w[1] * w[1] + w[2] * w[2], w[4] * w[4] + w[5] * w[5] + w[6] * w[6], w[8] * w[8] + w[9] * w[9] + w[10] * w[10]));
        const radius = b.radius * scale + CULL_MARGIN;
        minX = Math.min(minX, CENTER[0] - radius); maxX = Math.max(maxX, CENTER[0] + radius);
        minY = Math.min(minY, CENTER[1] - radius); maxY = Math.max(maxY, CENTER[1] + radius);
        minZ = Math.min(minZ, CENTER[2] - radius); maxZ = Math.max(maxZ, CENTER[2] + radius);
      }
      out[o] = (minX + maxX) / 2; out[o + 1] = (minY + maxY) / 2; out[o + 2] = (minZ + maxZ) / 2;
      out[o + 3] = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2;
    };
    const slotInFrustum = (s, o, planes) => {
      const x = s[o], y = s[o + 1], z = s[o + 2], r = s[o + 3];
      for (let i = 0; i < 24; i += 4) {
        if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) return false;
      }
      return true;
    };
    // The node in slot i takes the next slot of the draw region, its sphere with it.
    const drawSlot = (rec, i) => {
      const j = rec.drawCount++, nodes = rec.nodes, s = rec.spheres, node = nodes[i];
      nodes[i] = nodes[j];
      nodes[j] = node;
      for (let k = 0; k < 4; k++) {
        const t = s[i * 4 + k];
        s[i * 4 + k] = s[j * 4 + k];
        s[j * 4 + k] = t;
      }
    };
    // Shadow and mirror draw every instance of a record; one wholly outside that pass's clip volume skips the
    // draw call, partial records draw in full.
    const markLightVisible = () => {
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (rec.geometry.castShadow === false || !rec.viewCount) { rec.lightVisible = false; continue; }
        const sphere = rec.batch && rec.batch.cullSphere;
        let visible = rec.batch ? !sphere || sphereInFrustum(sphere[0], sphere[1], sphere[2], sphere[3] + CULL_MARGIN, LIGHT_FRUSTUM) : false;
        for (let k = 0; !rec.batch && !visible && k < rec.viewCount; k++) {
          const node = rec.nodes[k], o = k * 4;
          // A marked prop's true physical bound may fall wholly outside the shadow volume even while the
          // camera's extra one-metre cull margin overlaps it. Keep unmarked/rig/cloud bounds unchanged.
          visible = screenCullable(node) && !node.matrixCloud
            ? sphereInFrustum(rec.spheres[o],rec.spheres[o+1],rec.spheres[o+2],Math.min(rec.spheres[o+3],physicalRadius(node.geometry,node.world,0,false)),LIGHT_FRUSTUM)
            : slotInFrustum(rec.spheres,o,LIGHT_FRUSTUM);
        }
        rec.lightVisible = visible;
      }
    };
    // A caster is static once its instances, count and clip have held for its settle time. True when the
    // static set differs from the one baked (a promotion, a demotion, or a baked record gone from the pass).
    const casterPoses = new WeakMap();
    let stableCasters=false;
    const markShadowStatic = () => {
      let baked = 0, changed = false;
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        const n = rec.batch && rec.batch.drawInstanceCount !== undefined ? rec.drawCount : rec.viewCount, clip = rec.geometry.clipMinY ?? -1e6;
        const known=rec.shadowCount>=0;
        if (n !== rec.shadowCount || clip !== rec.shadowClip) {
          rec.shadowCount = n;
          rec.shadowClip = clip;
          rec.shadowChanged = shadowFrame;
        }
        const was = rec.shadowBake === shadowBake;
        if(stableCasters && known && rec.shadowChanged===shadowFrame)rec.shadowMobile=true;
        // Promote settled scenery together. A moved, clipped or removed caster still invalidates immediately.
        const eligible=!stableCasters || (!rec.shadowMobile && (was || !shadowStaticValid || shadowFrame%120===0));
        rec.shadowStatic = eligible && shadowFrame - rec.shadowChanged >= rec.shadowSettle && n > 0 && !!rec.mesh && rec.lightVisible && rec.geometry.castShadow !== false && !rec.geometry.mirrorRippleOnly;
        if (was) baked++;
        if (was !== rec.shadowStatic) changed = true;
      }
      return changed || baked !== shadowBakedCount;
    };
    // A long wall, flat floor or rail has a loose enclosing sphere. Project its three
    // transformed half-axes onto each capture plane to bound the rigid mesh exactly.
    const boxInMirror = (rec, index) => {
      const b = boundsOf(rec.geometry), w = rec.nodes[index].world, planes = MIRROR_FRUSTUM;
      const hx = (b.max[0] - b.min[0]) * .5, hy = (b.max[1] - b.min[1]) * .5, hz = (b.max[2] - b.min[2]) * .5;
      const o = index * 4, x = rec.spheres[o], y = rec.spheres[o+1], z = rec.spheres[o+2];
      for (let j = 0; j < 24; j += 4) {
        const a = planes[j], b = planes[j+1], c = planes[j+2];
        const d = a*x + b*y + c*z + planes[j+3];
        if (d >= 0) continue;
        const r = hx*Math.abs(a*w[0]+b*w[1]+c*w[2]) + hy*Math.abs(a*w[4]+b*w[5]+c*w[6])
          + hz*Math.abs(a*w[8]+b*w[9]+c*w[10]);
        if (d < -r-.002) return false;
      }
      return true;
    };
    const markMirrorVisible = (trimInstances) => {
      const captureRecords = cameraFeedSource?.captureRecords || activeRecords;
      for (let i = 0; i < captureRecords.length; i++) {
        const rec = captureRecords[i];
        const count = cameraFeedCapture ? rec.count : rec.viewCount;
        const sphere = rec.batch && rec.batch.cullSphere;
        let visible = count > 0 && rec.batch ? !sphere || sphereInFrustum(sphere[0], sphere[1], sphere[2], sphere[3] + CULL_MARGIN, MIRROR_FRUSTUM) : false;
        const g = rec.geometry;
        let end = count;
        rec.trimMirror = trimInstances && !rec.batch && !g.meshRig && !g.projective && rec.mesh?.count >= 96;
        if (rec.trimMirror) {
          if (!rec.mirrorMask || rec.mirrorMask.length < count) rec.mirrorMask = new Uint8Array(Math.max(8,count*2));
          const rigid = !g.sway && !g.swing && !g.lakeWaves && !g.lakeBody && !g.lakeChargeRise && !g.lines.length;
          end = 0;
          for (let k = 0; k < count; k++) {
            const keep = slotInFrustum(rec.spheres,k*4,MIRROR_FRUSTUM)
              && (!rigid || rec.nodes[k].matrixCloud || boxInMirror(rec,k));
            rec.mirrorMask[k] = keep;
            if (keep) end = k+1;
          }
          visible = end > 0;
        } else for (let k = 0; !rec.batch && !visible && k < count; k++) visible = slotInFrustum(rec.spheres,k*4,MIRROR_FRUSTUM);
        rec.mirrorCount = end;
        rec.mirrorVisible = visible;
      }
    };
    // Only explicitly marked props participate: a character's small parts and the tiny glyphs of a visible
    // Matrix mosaic remain one authored picture. Main-camera rejection never removes shadow/mirror instances.
    const screenStates = new WeakMap();
    const screenCullable = (node) => {
      const g = node.geometry;
      return node.screenCull === true && !g.meshRig && !g.projective && !g.portalSurface && !g.imageSurface
        && !g.reflector && !g.mirrorSource && !g.matrixGlyph && !g.matrixRevealBacking && !g.matrixLocalGlyphSurface
        && !g.matrixSourceGeometry && !node.mirror && !node.mirrorPortal;
    };
    const physicalRadius = (g, w, o = 0, deform = true) => {
      const b = boundsOf(g), a = Math.abs(w[o]), c = Math.abs(w[o + 1]), d = Math.abs(w[o + 2]);
      const e = Math.abs(w[o + 4]), f = Math.abs(w[o + 5]), h = Math.abs(w[o + 6]);
      const i = Math.abs(w[o + 8]), j = Math.abs(w[o + 9]), k = Math.abs(w[o + 10]);
      // These bound the largest stretch even with shear. The Gram row sum stays tight for rotated scales:
      // orthogonal columns have zero cross terms, while absolute dot products retain a safe shear bound.
      const xx = a*a+c*c+d*d, yy = e*e+f*f+h*h, zz = i*i+j*j+k*k;
      const xy = Math.abs(w[o]*w[o+4]+w[o+1]*w[o+5]+w[o+2]*w[o+6]);
      const xz = Math.abs(w[o]*w[o+8]+w[o+1]*w[o+9]+w[o+2]*w[o+10]);
      const yz = Math.abs(w[o+4]*w[o+8]+w[o+5]*w[o+9]+w[o+6]*w[o+10]);
      const frobenius = xx+yy+zz, gram = Math.max(xx+xy+xz, yy+xy+yz, zz+xz+yz);
      const norm = Math.max(a+c+d, e+f+h, i+j+k) * Math.max(a+e+i, c+f+j, d+h+k);
      const wind = deform ? 1.35 * Math.max(0,g.sway || 0) * Math.max(0, b.max[1]) ** 2 + 0.066 * Math.max(0,g.swing || 0) : 0;
      return b.radius * Math.sqrt(Math.min(frobenius, norm, gram)) + wind;
    };
    const screenDiameter = (x, y, z, radius) => {
      const vx = view[0]*x+view[4]*y+view[8]*z+view[12];
      const vy = view[1]*x+view[5]*y+view[9]*z+view[13];
      const vz = view[2]*x+view[6]*y+view[10]*z+view[14];
      // Keep spheres intersecting the near plane, crossing the eye, or carrying invalid bounds.
      if (!(radius >= 0) || !Number.isFinite(radius) || -vz - radius <= collectNear) return Infinity;
      const w = proj[11]*vz+proj[15], dw = Math.abs(proj[11])*radius;
      const near = w-dw, far = w+dw;
      if (!(near > 0)) return Infinity;
      const nx = proj[0]*vx+proj[8]*vz+proj[12], ny = proj[5]*vy+proj[9]*vz+proj[13];
      const dx = (Math.abs(proj[0])+Math.abs(proj[8]))*radius, dy = (Math.abs(proj[5])+Math.abs(proj[9]))*radius;
      // Project the sphere's enclosing camera-space box. All four numerator/denominator combinations bound
      // both perspective and orthographic/blended projections, including an off-axis object's depth extent.
      const minX = Math.min((nx-dx)/near,(nx-dx)/far,(nx+dx)/near,(nx+dx)/far);
      const maxX = Math.max((nx-dx)/near,(nx-dx)/far,(nx+dx)/near,(nx+dx)/far);
      const minY = Math.min((ny-dy)/near,(ny-dy)/far,(ny+dy)/near,(ny+dy)/far);
      const maxY = Math.max((ny-dy)/near,(ny-dy)/far,(ny+dy)/near,(ny+dy)/far);
      return Math.max((maxX-minX)*width,(maxY-minY)*height)*0.5;
    };
    const screenVisible = (node, s = null, o = 0, count = 0) => {
      if (!screenCullable(node)) return true;
      const threshold = screenStates.get(node) === false ? 2.2 : 1.8, g = node.geometry;
      let visible = false;
      if (node.instanceData) {
        // Preserve each explicit batch as one draw and one upload. Reject it only if every instance in its
        // camera prefix is tiny; mixed batches retain their original data/order and all passes' counts.
        const data = node.instanceData, b = boundsOf(g), cx = b.center[0], cy = b.center[1], cz = b.center[2];
        for (let i = 0; !visible && i < count; i++) {
          const p = i*INSTANCE_FLOATS;
          const x = data[p]*cx+data[p+4]*cy+data[p+8]*cz+data[p+12];
          const y = data[p+1]*cx+data[p+5]*cy+data[p+9]*cz+data[p+13];
          const z = data[p+2]*cx+data[p+6]*cy+data[p+10]*cz+data[p+14];
          visible = screenDiameter(x,y,z,physicalRadius(g,data,p)) >= threshold;
        }
      } else visible = screenDiameter(s[o],s[o+1],s[o+2],physicalRadius(g,node.world)) >= threshold;
      if (visible !== screenStates.get(node)) screenStates.set(node,visible);
      return visible;
    };
    const foliageStates = new WeakMap();
    const foliageGeometry = (node) => {
      const g = node.geometry, lods = g.foliageLods;
      // Explicit batches and aperture-specific wrappers retain their current source. Enrolled hub foliage is
      // ordinary instancing; collision, picking, cutaways and cull spheres always read the untouched high mesh.
      if (!lods || lods.owner !== g || node.instanceData || g.matrixSourceGeometry || g.clipPlane || g.clipSlab || g.clipSlab2) return g;
      const b = boundsOf(g), w = node.world;
      mat4.transformPoint(CENTER, w, b.center[0], b.center[1], b.center[2]);
      const pixels = screenDiameter(CENTER[0], CENTER[1], CENTER[2], physicalRadius(g, w));
      const lower = qualityName === "low" ? 180 : qualityName === "medium" ? 150 : 120;
      const upper = qualityName === "low" ? 220 : qualityName === "medium" ? 185 : 150;
      const farLower = qualityName === "low" ? 36 : qualityName === "medium" ? 30 : 24;
      const farUpper = qualityName === "low" ? 46 : qualityName === "medium" ? 40 : 32;
      let states = foliageStates.get(g);
      if (!states) { states = new WeakMap(); foliageStates.set(g, states); }
      const previous = states.get(node);
      let level = previous;
      if (level === undefined) level = pixels < farLower ? 2 : pixels < lower ? 1 : 0;
      else if (level === 0) { if (pixels < lower) level = pixels < farLower ? 2 : 1; }
      else if (pixels > upper) level = 0;
      else if (level === 1 && pixels < farLower) level = 2;
      else if (level === 2 && pixels > farUpper) level = 1;
      if (level !== previous) states.set(node, level);
      return level === 0 ? g : level === 1 ? lods.medium : lods.far;
    };
    const collect = (node) => {
      if (!node.geometry || !rigMode && node.geometry.meshRig || hiddenFromCutaway(node) || cutawayFade === 1 && node.geometry.cutawayHide) return;
      if (collectingCapture && viewNodes.get(node) === shadowFrame) return;
      if (scopedView && !collectingCapture) viewNodes.set(node, shadowFrame);
      if (!collectingCapture && (node.mirror || node.mirrorPortal)) {
        if (mirror.node) throw new Error("A scene may contain at most one mirror node");
        mirror.node = node;
        mirror.geometry = node.geometry;
        mirror.portal = !!node.mirrorPortal;
        mirror.reveal = Math.max(0, Math.min(1, node.mirrorReveal || 0));
        mirror.walkThrough = !!node.mirrorWalkThrough;
        mirrorDebug.active = true;
        mirrorDebug.portal = mirror.portal;
        mirrorDebug.reveal = mirror.reveal;
      }
      const rec = recordFor(foliageGeometry(node));
      if (!collectingCapture && (node.mirror || node.mirrorPortal)) mirror.record = rec;
      if (!collectingCapture && node.geometry.reflector) {
        reflectorNodes.push(node);
        reflectorTarget(node.geometry).record = rec;
      }
      if (!rec.active) {
        rec.active = true;
        rec.count = 0;
        rec.viewCount = 0;
        rec.drawCount = 0;
        rec.cameraHiddenCount = 0;
        activeRecords[activeCount++] = rec;
        if (rec.geometry.dynamic) refreshDynamic(rec);
      }
      if (node.instanceData) {
        rec.batch = node;
        rec.count = node.instanceCount;
        rec.drawCount = collectingCapture ? 0 : node.drawInstanceCount === undefined ? rec.count : Math.max(0, Math.min(rec.count, node.drawInstanceCount));
        suppressed += rec.count - rec.drawCount;
        rec.offscreen = !!node.cullSphere && !sphereInFrustum(node.cullSphere[0], node.cullSphere[1], node.cullSphere[2], node.cullSphere[3] + CULL_MARGIN);
        if (!rec.offscreen && !screenVisible(node,null,0,rec.drawCount)) {
          rec.offscreen = true;
          smallCulled += rec.drawCount;
        }
        return;
      }
      // In-frustum nodes stay in front of the culled ones by swapping into the draw region.
      const idx = rec.count++;
      rec.nodes[idx] = node;
      if (rec.spheres.length < rec.count * 4) {
        const grown = new Float64Array(Math.max(rec.count * 4, rec.spheres.length * 2));
        grown.set(rec.spheres);
        rec.spheres = grown;
      }
      // Camera-hidden nodes still cast shadows and appear in the mirror.
      cullForRender(node, rec.spheres, idx * 4);
      // Capture-only instances append after the room's prefix. They must never
      // enter its main, shadow or mirror draws, even when sharing a geometry.
      if (collectingCapture) return;
      if (pastFog(node.geometry, rec.spheres, idx * 4)) { rec.count--; culled++; return; }
      if (node.smokeOpacity === 0 || hiddenFromCamera(node)) {
        rec.cameraHiddenCount++;
        suppressed++;
      } else if (!slotInFrustum(rec.spheres, idx * 4, FRUSTUM)) culled++;
      else if (screenVisible(node,rec.spheres,idx*4)) drawSlot(rec,idx);
      else { culled++; smallCulled++; }
    };
    const collectRig = (node) => { if (!node.meshRigSource) collect(node); };
    const updateRig = (rec) => {
      const rig = rec.geometry.meshRig;
      if (!rig) return;
      let moved = false;
      for (let i = 0; i < rig.nodes.length; i++) {
        const node = rig.nodes[i];
        // Race pose keeps these geometries immutable; fail rather than drawing a stale mesh.
        if (node.geometry !== rig.sources[i]) throw new Error("A mesh rig joint changed geometry");
        let visible = !hiddenFromCutaway(node);
        for (let parent = node; visible && parent; parent = parent.parent) visible = parent.visible;
        const camera = visible && !hiddenFromCamera(node) && node.smokeOpacity !== 0 ? 1 : 0, shadow = visible && node.geometry.castShadow !== false ? 1 : 0;
        if (rig.visibility[i * 3] !== camera || rig.visibility[i * 3 + 1] !== shadow || rig.visibility[i * 3 + 2] !== (visible ? 1 : 0)) moved = true;
        rig.visibility[i * 3] = camera; rig.visibility[i * 3 + 1] = shadow; rig.visibility[i * 3 + 2] = visible ? 1 : 0;
        for (let k = 0; k < 16; k++) {
          const value = Math.fround(node.world[k]), index = i * 16 + k;
          if (rig.matrices[index] !== value) { rig.matrices[index] = value; moved = true; }
        }
        const p = i * 4;
        rig.params[p] = node.ember > 0 ? -node.ember : node.glow;
        rig.params[p + 1] = node.scorch > 0 ? -node.scorch : node.highlight;
        rig.params[p + 2] = node.smokeOpacity === undefined ? matrixModeOf(node) : -1 - node.smokeOpacity;
        rig.params[p + 3] = 0;
      }
      if (moved) rec.shadowChanged = shadowFrame;
    };
    const applyRig = (program, rec, pass) => {
      const rig = rec.geometry.meshRig;
      if (program.rig !== rig) {
        gl.uniform1i(program.u.uRigCount, rig ? rig.nodes.length : 0);
        program.rig = rig;
      }
      if (!rig) return;
      gl.uniform1i(program.u.uRigPass, pass);
      gl.uniformMatrix4fv(program.u.uRigMatrices, false, rig.matrices);
      gl.uniform3fv(program.u.uRigVisibility, rig.visibility);
      if (program === programs.mesh) {
        gl.uniform4fv(program.u.uRigParams, rig.params);
        gl.uniform4fv(program.u.uRigVoxels, rig.voxels);
      }
    };
    // Matrix modes 2 and 3: an instance the wave can take wherever it stands, so its record needs the full shader.
    const isLiving = (mode) => mode > 1.5 && mode < 3.5;
    // With no Matrix wave running, the full shader adds to living instances only the standing (permanent) Matrix, and
    // only where one stands inside a cave's footprint (the shader's box from each mouth: 7 m deep, 3.35 m either side,
    // 4.15 m up). A living record whose instances' cull spheres all clear every footprint shades through the plain
    // variant like any other mesh: the island's cliff trees, which are living for the wave, no longer pay for the full
    // shader in every ordinary frame.
    const livingClear = (rec, matrix) => {
      if (!matrix || !(matrix.permanentCave > 0)) return true;
      if (rec.batch || !matrix.caves || !matrix.caveBounds) return false;
      const caves = matrix.caves, bounds = matrix.caveBounds, s = rec.spheres;
      for (let n = 0; n < rec.count; n++) {
        const x = s[n * 4], y = s[n * 4 + 1], z = s[n * 4 + 2], r = s[n * 4 + 3];
        for (let i = 0; i < caves.length / 4; i++) {
          const sr = caves[i * 4], cr = caves[i * 4 + 1], o = i * 4;
          if (!sr && !cr) continue;
          const depth = caves[o + 2] - (x * sr + z * cr), across = (x - bounds[o]) * cr - (z - bounds[o + 2]) * sr, height = y - bounds[o + 1];
          if (depth - r <= bounds[o + 3] && (i + 1 === matrix.permanentCave || depth + r >= 0)
            && Math.abs(across) - r <= 3.35 && height + r >= 0 && height - r <= 4.15) return false;
        }
      }
      return true;
    };
    const uploadInstances = (rec) => {
      const need = rec.count * INSTANCE_FLOATS;
      if (rec.batch) {
        const initial = !rec.capacity;
        // A geometry reused as a batch must not leave an ordinary instance cache to masquerade as its GPU data.
        rec.data = null;
        // A reserved pool that has never held an instance owns no GPU memory until it does.
        if (!need && initial) { rec.streaming = false; return; }
        // Preserve fixed reservations and the existing geometric variable-capacity policy independently of streaming.
        const cap = rec.batch.fixedInstanceCapacity ? rec.batch.instanceData.length : Math.min(rec.batch.instanceData.length, Math.max(need, rec.capacity * 2));
        if (rec.capacity < cap) {
          gl.bindBuffer(gl.ARRAY_BUFFER, rec.ibo);
          gl.bufferData(gl.ARRAY_BUFFER, cap * 4, gl.DYNAMIC_DRAW);
          rec.capacity = cap;
          rec.batchVersion = -1;
        }
        if (rec.batchVersion !== rec.batch.instanceVersion || rec.instanceCount !== rec.count) {
          rec.instanceChanged = rec.shadowChanged = shadowFrame;
          rec.streamFrame = -1;
          rec.streaming = need > 0 && !initial;
          // First use is a private static upload. Subsequent changing versions/counts share one live stream span.
          // Never pass zero length: WebGL interprets it as the remainder of the reserved source array.
          if (need > 0 && initial) {
            gl.bindBuffer(gl.ARRAY_BUFFER, rec.ibo);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, rec.batch.instanceData, 0, need);
          }
          rec.batchVersion = rec.batch.instanceVersion;
          rec.instanceCount = rec.count;
          rec.living = false;
          for (let o = 18; o < need && !rec.living; o += INSTANCE_FLOATS) rec.living = isLiving(rec.batch.instanceData[o]);
        }
        if (!need) rec.streaming = false;
        if (!rec.streaming) bindRecordInstances(rec, rec.ibo);
        return;
      }
      rec.batchVersion = -1;
      if (!rec.data || rec.data.length < need) {
        rec.data = new Float32Array(Math.max(need, (rec.data ? rec.data.length : 0) * 2, INSTANCE_FLOATS));
      }
      // Keep the existing changed-span comparison: transforms also feed shadowStatic, while glow/mode changes
      // require an instance upload without invalidating a static shadow.
      const d = rec.data;
      // Detect changed blocks before the shared stream copies the complete record for all passes.
      let lo = need, hi = 0, moved = false, living = false;
      for (let i = 0; i < rec.count; i++) {
        const n = rec.nodes[i], w = n.world;
        const o = i * INSTANCE_FLOATS;
        let dirty = false;
        const cloudOffset = n.matrixCloud ? Math.min(0, cutawayCloudY - w[13]) * cutawayCloudMix : 0;
        for (let j = 0; j < 16; j++) {
          const value = j === 13 && cloudOffset ? Math.fround(w[j] + cloudOffset) : w[j];
          if (d[o + j] !== value) { d[o + j] = value; dirty = true; }
        }
        // The main view sorts visible instances to the front. This changes the upload order,
        // but a fixed chair still casts exactly the same shadow when the visitor turns around.
        if(stableCasters && !rec.shadowMobile && !rec.geometry.meshRig && rec.geometry.castShadow!==false){
          let pose=casterPoses.get(n);
          if(!pose){
            pose={world:new Float32Array(w),frame:shadowFrame,slot:i};
            casterPoses.set(n,pose);
            if(rec.shadowCount>=0)moved=true;
          }else{
            if(pose.frame!==shadowFrame-1)moved=true;
            if(dirty || pose.slot!==i)for(let j=0;j<16;j++)if(pose.world[j]!==w[j]){moved=true;break;}
            pose.frame=shadowFrame;pose.slot=i;
          }
        }else if(dirty)moved=true;
        // Sign-encoded fire/smoke in the cached upload: negative glow = ember, negative highlight = scorch,
        // mode = -1 - smokeOpacity.
        const portal = !!rec.geometry.portalSurface;
        const glow = Math.fround(portal ? n.portalTime : n.ember > 0 ? -n.ember : n.glow), highlight = Math.fround(portal ? n.portalSurge : n.scorch > 0 ? -n.scorch : n.highlight);
        const mode = portal ? (rec.geometry.portalRect ? 7 : 6) : Math.fround(n.smokeOpacity === undefined ? matrixModeOf(n) : -1 - n.smokeOpacity);
        if (d[o + 16] !== glow) { d[o + 16] = glow; dirty = true; }
        if (d[o + 17] !== highlight) { d[o + 17] = highlight; dirty = true; }
        if (d[o + 18] !== mode) { d[o + 18] = mode; dirty = true; }
        if (isLiving(mode)) living = true;
        const reveal = portal ? Math.fround(n.portalReveal) : 0;
        if (d[o + 19] !== reveal) { d[o + 19] = reveal; dirty = true; }
        if (dirty) {
          if (o < lo) lo = o;
          if (o + INSTANCE_FLOATS > hi) hi = o + INSTANCE_FLOATS;
        }
      }
      rec.living = living;
      // Shadow depth reads only the transform, so glow and mode changes leave a caster static.
      if (moved) rec.shadowChanged = shadowFrame;
      const changed = hi > lo || rec.instanceCount !== rec.count;
      rec.instanceCount = rec.count;
      if (changed) { rec.instanceChanged = shadowFrame; rec.streamFrame = -1; }
      if (!rec.capacity && !rec.streaming) {
        gl.bindBuffer(gl.ARRAY_BUFFER, rec.ibo);
        gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
        rec.capacity = d.length;
      } else if (changed || rec.streaming) {
        // A dirty record joins one shared upload instead of issuing its own bufferSubData. Keep it there until
        // its full instance data (including glow and camera ordering) has settled for the shadow settle window.
        rec.streaming = true;
      }
    };
    const uploadRigInstances = (rec) => { updateRig(rec); uploadInstances(rec); };
    const skipMirrorPass = (reason) => {
      mirrorDebug.skippedPassCount++;
      mirrorDebug.skipReason = reason;
      return false;
    };
    const reflectMirrorPoint = (out, point, center, normal) => {
      const d = (point.x - center[0]) * normal[0] + (point.y - center[1]) * normal[1] + (point.z - center[2]) * normal[2];
      out.x = point.x - 2 * d * normal[0];
      out.y = point.y - 2 * d * normal[1];
      out.z = point.z - 2 * d * normal[2];
    };
    // The floor often straddles the eye. Clip its enclosing planar rectangle to the near plane:
    // corners behind the camera cannot project the reflected ceiling onto an invisible strip of floor.
    const glossRect = (node, vp, bounds) => {
      const m = curveView, q = planarCorners, lo = bounds.min, hi = bounds.max;
      mat4.multiply(m, vp, node.world);
      for (let k = 0; k < 4; k++) {
        const x = k === 1 || k === 2 ? hi[0] : lo[0], y = k < 2 ? lo[1] : hi[1];
        for (let j = 0; j < 4; j++) q[k * 4 + j] = m[j] * x + m[4+j] * y + m[8+j] * lo[2] + m[12+j];
      }
      if (node.geometry.trimReflectionInstances) {
        // A tilted floor can cross the near plane far outside the viewport. Clip its
        // polygon in homogeneous space before taking a rectangle around the visible floor.
        let src = q, dst = clippedCorners, count = 4;
        for (let plane = 0; plane < 5; plane++) {
          const axis = plane === 0 ? 2 : (plane - 1) >> 1, sign = plane === 2 || plane === 4 ? -1 : 1;
          let next = 0, prev = (count - 1) * 4, a = src[prev+3] + sign * src[prev+axis];
          for (let at = 0; at < count * 4; at += 4) {
            const b = src[at+3] + sign * src[at+axis];
            if ((a < 0) !== (b < 0)) {
              const t = a / (a - b);
              for (let j = 0; j < 4; j++) dst[next++] = src[prev+j] + (src[at+j] - src[prev+j]) * t;
            }
            if (b >= 0) for (let j = 0; j < 4; j++) dst[next++] = src[at+j];
            prev = at; a = b;
          }
          if (!next) return false;
          count = next / 4;
          const swap = src; src = dst; dst = swap;
        }
        let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
        for (let at = 0; at < count * 4; at += 4) {
          const x = src[at] / src[at+3], y = src[at+1] / src[at+3];
          left = Math.min(left,x); right = Math.max(right,x);
          bottom = Math.min(bottom,y); top = Math.max(top,y);
        }
        MIRROR_RECT[0] = left; MIRROR_RECT[1] = bottom; MIRROR_RECT[2] = right; MIRROR_RECT[3] = top;
        return true;
      }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let at = 0, prev = 12; at < 16; prev = at, at += 4) {
        const dist = q[at+2] + q[at+3], prevDist = q[prev+2] + q[prev+3];
        if (dist >= 0) {
          const x = q[at] / q[at+3], y = q[at+1] / q[at+3];
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
        if ((dist >= 0) !== (prevDist >= 0)) {
          const t = prevDist / (prevDist - dist), w = q[prev+3] + (q[at+3] - q[prev+3]) * t;
          const x = (q[prev] + (q[at] - q[prev]) * t) / w, y = (q[prev+1] + (q[at+1] - q[prev+1]) * t) / w;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      if (minX === Infinity) return false;
      MIRROR_RECT[0] = minX; MIRROR_RECT[1] = minY; MIRROR_RECT[2] = maxX; MIRROR_RECT[3] = maxY;
      return true;
    };
    // NDC bounds of the mirror's vertices under a view-projection; false when none lie in front.
    const mirrorRect = (node, vp) => {
      const aperture = node.mirrorCaptureGeometry || node.geometry;
      if (node.geometry.gloss && !node.geometry.reflectorCurved) {
        const bounds = boundsOf(aperture);
        if (bounds.min[2] === bounds.max[2]) return glossRect(node, vp, bounds);
      }
      const verts = aperture.verts, world = node.world;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, behind = false;
      for (let i = 0; i < verts.length; i += 3) {
        mat4.transformPoint(MIRROR_POINT, world, verts[i], verts[i + 1], verts[i + 2]);
        mat4.transformPoint4(MIRROR_CLIP, vp, MIRROR_POINT[0], MIRROR_POINT[1], MIRROR_POINT[2]);
        if (MIRROR_CLIP[3] <= MIRROR_EPSILON) { behind = true; continue; }
        const x = MIRROR_CLIP[0] / MIRROR_CLIP[3], y = MIRROR_CLIP[1] / MIRROR_CLIP[3];
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
      if (minX === Infinity) return false;
      // An aperture crossing the eye plane can cover the viewport even when
      // its surviving vertices and centre are offscreen. Keep that capture
      // conservatively full-size instead of freezing the previous reflection.
      if (behind) { minX = minY = -1; maxX = maxY = 1; }
      MIRROR_RECT[0] = minX;
      MIRROR_RECT[1] = minY;
      MIRROR_RECT[2] = maxX;
      MIRROR_RECT[3] = maxY;
      return true;
    };
    const updateMirrorSide = (camera) => {
      if (!mirror.walkThrough) return;
      const world = mirror.node.world, center = mirrorDebug.planeCenter, normal = mirrorDebug.planeNormal;
      center[0] = world[12];
      center[1] = world[13];
      center[2] = world[14];
      const nlen = Math.hypot(world[8], world[9], world[10]) || 1;
      normal[0] = world[8] / nlen;
      normal[1] = world[9] / nlen;
      normal[2] = world[10] / nlen;
      const cameraSide = (camera.position.x - center[0]) * normal[0] + (camera.position.y - center[1]) * normal[1] + (camera.position.z - center[2]) * normal[2];
      mirror.frontFacing = cameraSide > MIRROR_EPSILON;
      mirrorDebug.planeDistance = Math.abs(cameraSide);
      mirror.portal = !!mirror.node.mirrorPortal;
      mirror.reveal = Math.max(0, Math.min(1, mirror.node.mirrorReveal || 0));
      mirrorDebug.portal = mirror.portal;
      mirrorDebug.reveal = mirror.reveal;
    };
    // Only the visible part of a curved pane needs capture texels. Clip its
    // triangles in the real eye's frustum, then bound their reflected rays.
    // Unlike a flat pane those rays need not remain inside reflected NDC +/-1.
    const curvedMirrorRect = (node) => {
      mat4.multiply(curveView, viewProj, node.world);
      mat4.multiply(curveReflection, mirrorViewProj, node.world);
      for (let plane = 0; plane < 5; plane++) {
        const row = plane >> 1, sign = plane & 1 ? -1 : 1;
        for (let col = 0; col < 4; col++) curvePlanes[plane * 4 + col] = curveView[col * 4 + 3]
          + (plane < 4 ? sign * curveView[col * 4 + row] : 0);
      }
      curvePlanes[19] -= MIRROR_EPSILON;
      const g = node.geometry, v = g.verts;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const f of g.faces) for (let tri = 1; tri + 1 < f.i.length; tri++) {
        let a = curveA, b = curveB, count = 3;
        for (let k = 0; k < 3; k++) {
          const at = f.i[k ? tri + k - 1 : 0] * 3;
          a[k * 3] = v[at]; a[k * 3 + 1] = v[at + 1]; a[k * 3 + 2] = v[at + 2];
        }
        for (let plane = 0; plane < 5 && count; plane++) {
          const o = plane * 4, nx = curvePlanes[o], ny = curvePlanes[o + 1], nz = curvePlanes[o + 2], d = curvePlanes[o + 3];
          let output = 0, prev = (count - 1) * 3, pd = nx * a[prev] + ny * a[prev + 1] + nz * a[prev + 2] + d;
          for (let k = 0; k < count; k++) {
            const at = k * 3, cd = nx * a[at] + ny * a[at + 1] + nz * a[at + 2] + d;
            if ((pd >= 0) !== (cd >= 0)) {
              const t = pd / (pd - cd);
              for (let j = 0; j < 3; j++) b[output * 3 + j] = a[prev + j] + (a[at + j] - a[prev + j]) * t;
              output++;
            }
            if (cd >= 0) { b[output * 3] = a[at]; b[output * 3 + 1] = a[at + 1]; b[output * 3 + 2] = a[at + 2]; output++; }
            prev = at; pd = cd;
          }
          const swap = a; a = b; b = swap; count = output;
        }
        for (let k = 0; k < count; k++) {
          mat4.transformPoint4(MIRROR_CLIP, curveReflection, a[k * 3], a[k * 3 + 1], a[k * 3 + 2]);
          if (MIRROR_CLIP[3] <= MIRROR_EPSILON) return false;
          const x = MIRROR_CLIP[0] / MIRROR_CLIP[3], y = MIRROR_CLIP[1] / MIRROR_CLIP[3];
          minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
        }
      }
      if (!(maxX > minX && maxY > minY)) return false;
      // A small filtering guard avoids sampling the unrendered texture gutter.
      const padX = (maxX - minX) * 0.005, padY = (maxY - minY) * 0.005;
      MIRROR_RECT[0] = minX - padX; MIRROR_RECT[1] = minY - padY;
      MIRROR_RECT[2] = maxX + padX; MIRROR_RECT[3] = maxY + padY;
      return true;
    };
    // Readies the reflected camera for the mirror, or for a reflector when `target` is one; only the mirror's own
    // capture writes the debug readout.
    const prepareMirrorCamera = (camera, node = mirror.node, target = mirror) => {
      const own = target === mirror, world = node.world, center = own ? mirrorDebug.planeCenter : REFLECTOR_CENTER, normal = own ? mirrorDebug.planeNormal : REFLECTOR_NORMAL;
      center[0] = world[12];
      center[1] = world[13];
      center[2] = world[14];
      const nlen = Math.hypot(world[8], world[9], world[10]) || 1;
      normal[0] = world[8] / nlen;
      normal[1] = world[9] / nlen;
      normal[2] = world[10] / nlen;
      const cameraSide = (camera.position.x - center[0]) * normal[0] + (camera.position.y - center[1]) * normal[1] + (camera.position.z - center[2]) * normal[2];
      if (cameraSide <= MIRROR_EPSILON) return own && skipMirrorPass("back-facing");
      if (!mirrorRect(node, viewProj) || MIRROR_RECT[2] < -1 || MIRROR_RECT[0] > 1 || MIRROR_RECT[3] < -1 || MIRROR_RECT[1] > 1) {
        return own && skipMirrorPass("offscreen");
      }
      const area = (Math.min(1, MIRROR_RECT[2]) - Math.max(-1, MIRROR_RECT[0])) * width * 0.5 * (Math.min(1, MIRROR_RECT[3]) - Math.max(-1, MIRROR_RECT[1])) * height * 0.5;
      if (area <= 0) return own && skipMirrorPass("negligible");
      const curved = !!node.geometry.reflectorCurved;
      const visibleWidth = (Math.min(1, MIRROR_RECT[2]) - Math.max(-1, MIRROR_RECT[0])) * width * 0.5;
      const visibleHeight = (Math.min(1, MIRROR_RECT[3]) - Math.max(-1, MIRROR_RECT[1])) * height * 0.5;
      if (own) {
        // Keep even a tiny mirror live. Its viewport shrinks below; only its refresh rate steps down, to at most
        // eight displayed frames between captures. Close low-tier mirrors keep their four-frame budget.
        mirror.cadence = area * 25 < width * height
          ? Math.max(settings.mirrorCadence, Math.min(8, Math.ceil(128 / Math.sqrt(area))))
          : qualityName === "low" ? settings.mirrorCadence : 1;
      }
      reflectMirrorPoint(mirrorEye, camera.position, center, normal);
      reflectMirrorPoint(mirrorTarget, camera.target, center, normal);
      // Aim the capture through the plane so close grazing rays never cross
      // its eye plane. Cropping below still spends texels only on visible glass.
      if (curved) { mirrorTarget.x = mirrorEye.x + normal[0]; mirrorTarget.y = mirrorEye.y + normal[1]; mirrorTarget.z = mirrorEye.z + normal[2]; }
      const up = camera.up || UP, upDot = up.x * normal[0] + up.y * normal[1] + up.z * normal[2];
      mirrorUp.x = up.x - 2 * upDot * normal[0];
      mirrorUp.y = up.y - 2 * upDot * normal[1];
      mirrorUp.z = up.z - 2 * upDot * normal[2];
      mat4.lookAt(mirrorView, mirrorEye, mirrorTarget, mirrorUp);
      BL.scene.cameraProjection(mirrorProj, camera, width / height, Math.min(camera.near, cameraSide * 0.5));
      // Reflect the actual view and capture only visible glass. Fitting the
      // entire aperture to a perpendicular camera spends nearly all capture
      // texels offscreen at close range, making reflections blur and crawl.
      mat4.multiply(mirrorViewProj, mirrorProj, mirrorView);
      if (curved ? !curvedMirrorRect(node) : !mirrorRect(node, mirrorViewProj)) return false;
      const left = curved ? MIRROR_RECT[0] : Math.max(-1, MIRROR_RECT[0]), right = curved ? MIRROR_RECT[2] : Math.min(1, MIRROR_RECT[2]);
      const bottom = curved ? MIRROR_RECT[1] : Math.max(-1, MIRROR_RECT[1]), top = curved ? MIRROR_RECT[3] : Math.min(1, MIRROR_RECT[3]);
      const cropX = (left + right) * 0.5, cropY = (bottom + top) * 0.5;
      const halfX = (right - left) * 0.5, halfY = (top - bottom) * 0.5;
      const screenWidth = Math.max(1, curved ? visibleWidth : halfX * width), screenHeight = Math.max(1, curved ? visibleHeight : halfY * height);
      // A glossy reflector's capture is softened anyway, so it takes half the tier's size.
      const cap = node.geometry.gloss ? Math.ceil(settings.mirror * GLOSS_CAPTURE.size) : settings.mirror;
      const targetWidth = target.renderWidth = Math.max(1, Math.min(cap, Math.ceil(screenWidth * dpr)));
      const targetHeight = target.renderHeight = Math.max(1, Math.min(cap, Math.ceil(screenHeight * dpr)));
      if (own) {
        mirrorDebug.width = targetWidth;
        mirrorDebug.height = targetHeight;
      }
      for (let col = 0; col < 16; col += 4) {
        mirrorProj[col] = (mirrorProj[col] - cropX * mirrorProj[col + 3]) / halfX;
        mirrorProj[col + 1] = (mirrorProj[col + 1] - cropY * mirrorProj[col + 3]) / halfY;
      }
      // Sky rays unproject through the cropped projection, before the oblique clip bends z.
      mat4.multiply(mirrorViewProj, mirrorProj, mirrorView);
      skyInverse(mirrorInvViewProj, mirrorProj, mirrorView);
      mat4.transformPoint(MIRROR_POINT, mirrorView, center[0], center[1], center[2]);
      let cx = mirrorView[0] * normal[0] + mirrorView[4] * normal[1] + mirrorView[8] * normal[2];
      let cy = mirrorView[1] * normal[0] + mirrorView[5] * normal[1] + mirrorView[9] * normal[2];
      let cz = mirrorView[2] * normal[0] + mirrorView[6] * normal[1] + mirrorView[10] * normal[2];
      const clen = Math.hypot(cx, cy, cz) || 1;
      cx /= clen;
      cy /= clen;
      cz /= clen;
      let cw = -(cx * MIRROR_POINT[0] + cy * MIRROR_POINT[1] + cz * MIRROR_POINT[2]);
      mat4.invert(mirrorInverseProj, mirrorProj);
      mat4.transformPoint4(mirrorClipCorner, mirrorInverseProj, cx >= 0 ? 1 : -1, cy >= 0 ? 1 : -1, 1);
      const qx = mirrorClipCorner[0], qy = mirrorClipCorner[1], qz = mirrorClipCorner[2], qw = mirrorClipCorner[3];
      const clipScale = 2 / (cx * qx + cy * qy + cz * qz + cw * qw);
      cx *= clipScale;
      cy *= clipScale;
      cz *= clipScale;
      cw *= clipScale;
      // A glossy sheet sits millimetres above its backing. The doorway's relaxed
      // clip can admit that backing at distance, blotting out parts of the reflection.
      const clip = node.geometry.gloss ? 1 : 0.998;
      mirrorProj[2] = cx - mirrorProj[3] * clip;
      mirrorProj[6] = cy - mirrorProj[7] * clip;
      mirrorProj[10] = cz - mirrorProj[11] * clip;
      mirrorProj[14] = cw - mirrorProj[15] * clip;
      mat4.multiply(mirrorViewProj, mirrorProj, mirrorView);
      if (!own) return true;
      mirrorDebug.cameraPosition[0] = mirrorEye.x;
      mirrorDebug.cameraPosition[1] = mirrorEye.y;
      mirrorDebug.cameraPosition[2] = mirrorEye.z;
      mirrorDebug.cameraTarget[0] = mirrorTarget.x;
      mirrorDebug.cameraTarget[1] = mirrorTarget.y;
      mirrorDebug.cameraTarget[2] = mirrorTarget.z;
      mirrorDebug.skipReason = "none";
      return true;
    };
    // How many pixels of the eye's view a reflector's glass covers, facing it; 0 when it faces away or is off screen.
    const reflectorArea = (node, camera) => {
      const w = node.world, nlen = Math.hypot(w[8], w[9], w[10]) || 1;
      if (((camera.position.x - w[12]) * w[8] + (camera.position.y - w[13]) * w[9] + (camera.position.z - w[14]) * w[10]) / nlen <= MIRROR_EPSILON) return 0;
      if (!mirrorRect(node, viewProj) || MIRROR_RECT[2] < -1 || MIRROR_RECT[0] > 1 || MIRROR_RECT[3] < -1 || MIRROR_RECT[1] > 1) return 0;
      return (Math.min(1, MIRROR_RECT[2]) - Math.max(-1, MIRROR_RECT[0])) * width * 0.5 * (Math.min(1, MIRROR_RECT[3]) - Math.max(-1, MIRROR_RECT[1])) * height * 0.5;
    };
    // Shard records retain a camera-visible prefix. Test their actual transformed vertices rather than the
    // collection sphere's extra metre; a sliver outside the viewport must not spend a whole scene capture.
    const shardCaptureVisible = (rec, index) => {
      const batch = rec.batch, world = batch ? batch.instanceData : rec.nodes[index].world;
      const o = batch ? index * INSTANCE_FLOATS : 0, verts = rec.geometry.verts;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, behind = false, outside = 63;
      for (let i = 0; i < verts.length; i += 3) {
        const x = world[o]*verts[i]+world[o+4]*verts[i+1]+world[o+8]*verts[i+2]+world[o+12];
        const y = world[o+1]*verts[i]+world[o+5]*verts[i+1]+world[o+9]*verts[i+2]+world[o+13];
        const z = world[o+2]*verts[i]+world[o+6]*verts[i+1]+world[o+10]*verts[i+2]+world[o+14];
        const cx = viewProj[0]*x+viewProj[4]*y+viewProj[8]*z+viewProj[12];
        const cy = viewProj[1]*x+viewProj[5]*y+viewProj[9]*z+viewProj[13];
        const cz = viewProj[2]*x+viewProj[6]*y+viewProj[10]*z+viewProj[14];
        const cw = viewProj[3]*x+viewProj[7]*y+viewProj[11]*z+viewProj[15];
        outside &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0)
          | (cy > cw ? 8 : 0) | (cz < -cw ? 16 : 0) | (cz > cw ? 32 : 0);
        if (cw <= MIRROR_EPSILON) { behind = true; continue; }
        const px = cx/cw, py = cy/cw;
        minX = Math.min(minX,px); maxX = Math.max(maxX,px);
        minY = Math.min(minY,py); maxY = Math.max(maxY,py);
      }
      if (outside || minX === Infinity) return false;
      // Crossing the eye can cover the viewport even while surviving corners lie outside it.
      if (behind) return true;
      const w = (Math.min(1,maxX)-Math.max(-1,minX))*width*0.5;
      const h = (Math.min(1,maxY)-Math.max(-1,minY))*height*0.5;
      return w > 0 && h > 0 && Math.max(w,h) >= 8;
    };
    const environmentCaptureVisible = () => {
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (!rec.geometry.mirrorSource || !rec.mesh || !rec.drawCount || rec.offscreen) continue;
        for (let k = 0; k < rec.drawCount; k++) if (shardCaptureVisible(rec,k)) return true;
      }
      return false;
    };
    const prepareEnvironmentCamera = (camera, face) => {
      const world = mirror.node.world, at = face * 6;
      // One fixed probe beside the glass is shared by all pooled panels. Their
      // normals select reflection directions immediately, between probe updates.
      mirrorEye.x = environment.origin[0] = world[12] + world[8] * 0.04;
      mirrorEye.y = environment.origin[1] = world[13] + world[9] * 0.04;
      mirrorEye.z = environment.origin[2] = world[14] + world[10] * 0.04;
      mirrorTarget.x = mirrorEye.x + CUBE_VIEWS[at];
      mirrorTarget.y = mirrorEye.y + CUBE_VIEWS[at + 1];
      mirrorTarget.z = mirrorEye.z + CUBE_VIEWS[at + 2];
      mirrorUp.x = CUBE_VIEWS[at + 3]; mirrorUp.y = CUBE_VIEWS[at + 4]; mirrorUp.z = CUBE_VIEWS[at + 5];
      mat4.lookAt(mirrorView, mirrorEye, mirrorTarget, mirrorUp);
      mat4.perspective(mirrorProj, Math.PI / 2, 1, 0.025, camera.far);
      mat4.multiply(mirrorViewProj, mirrorProj, mirrorView);
      skyInverse(mirrorInvViewProj, mirrorProj, mirrorView);
    };
    const ensureShardProgram = () => {
      if (!environment.program) {
        environment.program = compile(MIRROR_VS, SHARD_FS, ["uViewProj", "uShard", "uEnvironment", "uEye", "uViewDirection", "uTint", "uClipMaxY"]);
        mirrorDebug.resources++;
      }
      if (environment.ready) return true;
      if (environment.program.failed) return false;
      if (parallel && !gl.getProgramParameter(environment.program.prog, parallel.COMPLETION_STATUS_KHR)) return false;
      try { finishProgram(environment.program); }
      catch (err) { environment.program.failed = err; return false; }
      environment.ready = true;
      return true;
    };
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const budget = Math.sqrt(MAX_PIXELS / Math.max(1, width * height));
      dpr = Math.min(budget, Math.max(0.75, Math.min(window.devicePixelRatio || 1, settings.dpr) * scale));
      size.width = width;
      size.height = height;
      pw = Math.max(1, Math.floor(width * dpr));
      ph = Math.max(1, Math.floor(height * dpr));
      if (canvas.width !== pw) canvas.width = pw;
      if (canvas.height !== ph) canvas.height = ph;
      buildFbo();
    };
    const init = () => {
      maxSamples = gl.getParameter(gl.MAX_SAMPLES);
      parallel = gl.getExtension("KHR_parallel_shader_compile");
      // Every flat varying is the same at a triangle's three corners, so the first corner draws the same pixels as
      // GL's default last. Under the default, ANGLE's Metal backend (Safari, Chrome on Apple) rewrites each flat
      // draw's vertices into index buffers it keeps: about 2.6 GB of GPU memory on the hub.
      const provoking = gl.getExtension("WEBGL_provoking_vertex");
      if (provoking) provoking.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);
      buildPrograms();
      if (rigProgramsRequested) prepareRigPrograms();
      buildMatrixTexture();
      buildShadow();
      resize();
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
    };
    const onLost = (e) => {
      e.preventDefault();
      res.projectionSets=projectionImage=res.projectionTexture=null;
      lost = true;
      lostFrames = 0;
      destroyInstanceStream();
      imageTextures = rippleBodyTextures = 0;
      for (const rec of records.values()) { rec.imageTexture = rec.rippleBodyTexture = rec.rippleBodyState = null; rec.imageElement = null; }
      forgetMirror();
    };
    const onRestored = () => {
      dsbGPU=null;
      destroyInstanceStream();
      records.clear();
      activeRecords.length = 0;
      clearPassRecords();
      res.fbo = null;
      res.shadow = null;
      res.matrixTexture = null;
      init();
      glStats?.reset();
      lost = false;
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    // The canvas's CSS is absolute inset:0 at 100% x 100%: only a viewport change moves it, so the frame loop
    // never re-reads its client box (a layout probe there lands right after the scene's HUD writes).
    const onResize = () => resize();
    window.addEventListener("resize", onResize);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", onResize);
    let projection=null, projectionImage=null;
    // Only the illuminated room requests these programs. The ordinary shaders and
    // depth pass stay byte-identical, including the high-throughput race rig.
    const projectedPrograms=(parent,rig)=>{
      const sets=res.projectionSets || (res.projectionSets=new Map());
      if(!sets.has(parent)){
        let fs=(rig?MESH_FS:ORDINARY_MESH_FS).replace("uniform float uDiffuseFloor;",`uniform sampler2D uCharacterProjection;
uniform int uReceiveProjection;
uniform vec4 uProjectionOrigin, uProjectionShape, uProjectionHearth, uProjectionVault;
uniform vec3 uProjectionDirection;
uniform float uDiffuseFloor;`)
          .replace("  vec3 lit = base * lightFactor;",`  vec3 leafSheen = vec3(0.0);
  if (uReceiveProjection != 0) {
    // The visible blade normal follows the wind-deformed triangle, including its folded tip.
    if (uReceiveProjection == 2) {
      vec3 bent = cross(dFdx(vWorld),dFdy(vWorld));
      if (dot(bent,bent)>1e-12) n = normalize(bent);
    }
    // Trace this animated surface point back to the actual glass in world space.
    ivec2 atlasSize = textureSize(uCharacterProjection,0);
    float slots = float(atlasSize.x / atlasSize.y);
    vec2 roofUV = 0.5 + (vWorld.xz-uProjectionVault.xy)/uProjectionVault.zw;
    if (min(roofUV.x,roofUV.y)>=0.0 && max(roofUV.x,roofUV.y)<=1.0) {
      vec3 skyGlass = texture(uCharacterProjection,vec2((slots-1.0+roofUV.x)/slots,roofUV.y)).rgb;
      lightFactor += skyGlass * (0.60 * max(n.y,0.0));
    }
    float distanceToGlass = (uProjectionOrigin.x - vWorld.x) * uProjectionShape.w;
    vec3 hit = vWorld + distanceToGlass * uProjectionDirection;
    float bay = floor((hit.z - uProjectionOrigin.z) / uProjectionOrigin.w + 0.5);
    float u = 0.5 + uProjectionShape.z * (hit.z - uProjectionOrigin.z - bay * uProjectionOrigin.w) / uProjectionShape.x;
    float v = 1.0 - (hit.y - uProjectionOrigin.y) / uProjectionShape.y;
    float hearthDistance = (uProjectionHearth.y - vWorld.z) / uProjectionDirection.z;
    bool onHearth = hearthDistance > 0.0 && hearthDistance < distanceToGlass;
    if (onHearth) {
      hit = vWorld + hearthDistance * uProjectionDirection;
      u = 0.5 + (hit.x - uProjectionHearth.x) / uProjectionHearth.z;
      v = 1.0 - (hit.y - 0.02) / uProjectionHearth.w;
      bay = slots-2.0;
    }
    if (distanceToGlass > 0.0 && bay >= 0.0 && (bay < slots-2.0 || onHearth) && min(u,v) >= 0.0 && max(u,v) <= 1.0) {
      float path = onHearth ? hearthDistance : distanceToGlass;
      float lod = clamp(log2(max(1.0,path*.33)),0.0,3.0);
      vec2 margin = vec2(exp2(ceil(lod))*.5/float(atlasSize.y));
      vec2 sampleUV=clamp(vec2(u,v),margin,1.0-margin);
      vec3 transmission = textureLod(uCharacterProjection,vec2((bay+sampleUV.x)/slots,sampleUV.y),lod).rgb;
      float incidence = dot(n,uProjectionDirection);
      if (uReceiveProjection == 2) {
        // Thin leaves transmit some light from the back. The waxy surface
        // returns a broader, lightly coloured highlight as it tips toward the eye.
        vec3 halfVector = uProjectionDirection + normalize(viewTowardEye(vWorld));
        float facing = max(dot(n,halfVector)*inversesqrt(max(dot(halfVector,halfVector),1e-8)),0.0);
        leafSheen = transmission * (.21 * pow(facing,12.0) * max(incidence,0.0));
        incidence = max(incidence,-.38*incidence);
      }
      lightFactor += transmission * (1.36 * max(incidence,0.0));
    }
  }
  vec3 lit = base * lightFactor + leafSheen;`);
        if(gl.getExtension("OES_shader_multisample_interpolation"))fs=fs.replace("#version 300 es","#version 300 es\n#extension GL_OES_shader_multisample_interpolation : require\n#define MATRIX_SAMPLE_INTERPOLATION");
        const uniforms=MESH_UNIFORMS.concat(["uCharacterProjection","uReceiveProjection","uProjectionOrigin","uProjectionShape","uProjectionHearth","uProjectionVault","uProjectionDirection"]);
        const vs=rig?MESH_VS:ORDINARY_MESH_VS,mesh=compile(vs,fs,uniforms);
        const plain=compile(vs,fs.replace("#version 300 es","#version 300 es\n#define PLAIN"),uniforms);
        sets.set(parent,{...parent,mesh,plain});
      }
      const set=sets.get(parent);
      if(!set.projectionReady){
        if(parallel && (!gl.getProgramParameter(set.mesh.prog,parallel.COMPLETION_STATUS_KHR) ||
            !gl.getProgramParameter(set.plain.prog,parallel.COMPLETION_STATUS_KHR)))return parent;
        finishProgram(set.mesh);finishProgram(set.plain);set.projectionReady=true;
      }
      return set;
    };
    const bindProjection=program=>{
      // Unit ten stays distinct from the comparison sampler even in scenes without glass.
      if(!projection || !program.u.uCharacterProjection)return;
      gl.uniform1i(program.u.uCharacterProjection,10);
      gl.uniform4fv(program.u.uProjectionOrigin,projection.origin);
      gl.uniform4fv(program.u.uProjectionShape,projection.shape);
      gl.uniform4fv(program.u.uProjectionHearth,projection.hearth);
      gl.uniform4fv(program.u.uProjectionVault,projection.vault);
      gl.uniform3fv(program.u.uProjectionDirection,projection.direction);
    };
    let imageTextures = 0, rippleBodyTextures = 0;
    const applyViewDirection = (program, projection, cameraView) => {
      const depth = projection[15];
      gl.uniform4f(program.u.uViewDirection, depth * cameraView[2], depth * cameraView[6], depth * cameraView[10], -projection[11]);
    };
    const applyCutaway = (program, geometry) => {
      const count = geometry?.cutawayPreserve ? 0 : cutawayCount;
      const opacity = geometry?.cutawayHide ? 1 - cutawayFade : 1;
      if (program.cutOpacity !== opacity) {
        gl.uniform1f(program.u.uCutawayOpacity, opacity);
        program.cutOpacity = opacity;
      }
      if (program.cutFrame !== cutawayFrame) {
        // The shader breaks on uCutCount 0 before reading a region, so with the count
        // at 0 on both sides the once-a-frame region upload carries nothing it reads.
        if (count !== 0 || program.cutCount !== 0) {
          gl.uniform4fv(program.u.uCutRegions, cutawayRegions);
          gl.uniform4fv(program.u.uCutBounds, cutawayBounds);
        }
        program.cutFrame = cutawayFrame;
      } else if (count !== 0 && program.cutCount === 0) {
        // The skipped upload above leaves a 0-to-N turn within the frame to catch up.
        gl.uniform4fv(program.u.uCutRegions, cutawayRegions);
        gl.uniform4fv(program.u.uCutBounds, cutawayBounds);
      }
      if (program.cutCount !== count) {
        gl.uniform1i(program.u.uCutCount, count);
        program.cutCount = count;
      }
    };
    // The director calls this behind the entry fade, including far LODs not visible in the starting view.
    const prepareScene = (geometries) => {
      for (const geometry of geometries) {
        const surface = geometry.imageSurface;
        if (surface?.atlas && !surface.canvas) BL.models.paintFoliageAtlas(surface);
      }
    };
    // One owned texture per canvas surface. Painting changes its revision; geometry and GPU buffers stay put.
    const bindCanvasSurface = (rec, program) => {
      const surface = rec.geometry.imageSurface;
      if (surface?.atlas && !surface.canvas) BL.models.paintFoliageAtlas(surface);
      const canvas = surface?.canvas;
      const feed = cameraFeedRoom && surface?.seedFeed && surface.feed.pending ? surface.seedFeed : surface?.feed;
      const version = feed ? feed.geometry.imageSurface.version : surface?.version;
      // A face capture sees the clean prewarm image in its background TVs. That image was taken
      // before any TV showed a face, so repeated live captures cannot deepen the recursion.
      const feedGeometry = feed && (feed.seedOnly || cameraFeedRoom && feed.roomBackground) ? feed.backGeometry : feed?.geometry;
      const feedTarget = feed ? reflectorTargets.get(feedGeometry) : null;
      const feedReady = !!feedTarget?.valid && (!feed.pending || feed.holdFrame);
      const fade = feedReady && feedTarget.previousTex ? Math.max(0, 1 - (cameraFeedBlendClock - feedTarget.previousAt) / 450) : 0;
      const blend = fade * fade * (3 - 2 * fade);
      if (program.canvasBlend !== blend) { gl.uniform1f(program.u.uCanvasBlend, blend); program.canvasBlend = blend; }
      if (program.u.uCanvasPrevious) {
        const previous = blend ? feedTarget.previousTex : res.matrixTexture;
        if (canvasPreviousTexture !== previous) {
          gl.activeTexture(gl.TEXTURE0 + 9); gl.bindTexture(gl.TEXTURE_2D, previous); gl.activeTexture(gl.TEXTURE0);
          canvasPreviousTexture = previous;
        }
      }
      let identity = canvas ? canvasSurfaces.get(surface) : 0;
      if (canvas && !identity) { identity = ++canvasSurfaceSerial; canvasSurfaces.set(surface, identity); }
      if (program.canvasSurfaceId !== identity || canvas && program.canvasSurfaceVersion !== version) {
        gl.uniform1f(program.u.uCanvasSurface, canvas ? (surface.softVolume ? 3 : surface.blend ? 2 : 1) : 0);
        gl.uniform1f(program.u.uCanvasFeed, feedReady ? 1 : 0);
        // Keep only a number: an idle depth program must never retain a departed scene's canvas.
        program.canvasSurfaceId = identity;
        program.canvasSurfaceVersion = canvas ? version : -1;
        if (canvas) {
          gl.uniform1f(program.u.uCanvasAtlas, surface.atlas ? 1 : 0);
          if (surface.atlas) { gl.uniform3fv(program.u.uCanvasAtlasMin, surface.atlasMin); gl.uniform3fv(program.u.uCanvasAtlasMax, surface.atlasMax); }
          gl.uniform4fv(program.u.uCanvasRect, surface.rect);
          gl.uniform2f(program.u.uCanvasScale, (surface.width || canvas.width) / canvas.width, (surface.height || canvas.height) / canvas.height);
          const bg = surface.background;
          gl.uniform3f(program.u.uCanvasBackground, bg ? bg[0] / 255 : 0, bg ? bg[1] / 255 : 0, bg ? bg[2] / 255 : 0);
          if(surface.rain)gl.uniform3f(program.u.uCanvasCurve,-2,surface.rain.washStart||0,surface.rain.washScale||0);
          else if (surface.lunar) gl.uniform3f(program.u.uCanvasCurve, -1, 0, 0);
          else if (surface.curve) gl.uniform3fv(program.u.uCanvasCurve, surface.curve);
          else gl.uniform3f(program.u.uCanvasCurve, 0, 0, 0);
        }
      }
      if (!canvas) return;
      const rain=surface.rain;
      if(rain && (program.rainId!==identity || program.rainRevision!==rain.revision)){
        gl.uniform4iv(program.u.uRainShifts,rain.shifts);
        gl.uniform4f(program.u.uRainLayout,rain.period,rain.rows,rain.start||0,rain.frost);
        if(!rain.frost)gl.uniform4fv(program.u.uRainContact,rain.contacts);
        program.rainId=identity;program.rainRevision=rain.revision;
      }
      if(surface.owner)rec=recordFor(surface.owner);
      gl.activeTexture(gl.TEXTURE6);
      if (feedReady) { gl.bindTexture(gl.TEXTURE_2D, feedTarget.tex); gl.activeTexture(gl.TEXTURE0); return; }
      // Tile UVs are independent, but the fallback and live textures belong to the feed alone.
      if (feed) rec = recordFor(feed.geometry);
      if (!rec.imageTexture) {
        rec.imageTexture = gl.createTexture();
        imageTextures++;
        gl.bindTexture(gl.TEXTURE_2D, rec.imageTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, surface.atlas || surface.smooth ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, surface.atlas || surface.smooth ? gl.LINEAR : gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        rec.canvasWidth = canvas.width; rec.canvasHeight = canvas.height; rec.canvasVersion = version;
      } else {
        gl.bindTexture(gl.TEXTURE_2D, rec.imageTexture);
        if (rec.canvasWidth !== canvas.width || rec.canvasHeight !== canvas.height) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
          rec.canvasWidth = canvas.width; rec.canvasHeight = canvas.height; rec.canvasVersion = version;
        } else if (rec.canvasVersion !== version) {
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
          rec.canvasVersion = version;
        }
      }
      gl.activeTexture(gl.TEXTURE0);
    };
    // The astronomical plate is procedural at eyepiece resolution. Compile its program
    // only in a renderer that actually sees it and release it with that GL context.
    const drawAccretion = (rec, count, cameraPass, resume) => {
      const surface = rec.geometry.imageSurface;
      if (!res.programs.accretion) {
        const p = compile(IMAGE_VS, surface.accretion, ["uViewProj", "uRect", "uTime"]);
        finishProgram(p);
        res.programs.accretion = p;
      }
      const p = res.programs.accretion;
      gl.useProgram(p.prog);
      gl.uniformMatrix4fv(p.u.uViewProj, false, cameraPass ? viewProj : mirrorViewProj);
      gl.uniform4fv(p.u.uRect, surface.rect);
      gl.uniform1f(p.u.uTime, surface.time);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindVertexArray(rec.mesh.vao);
      drawPart(rec.mesh, 0, rec.mesh.count, count);
      gl.useProgram(resume.prog);
    };
    const drawImageSurface = (rec, count, cameraPass, resume) => {
      if (rec.geometry.imageSurface.accretion) { drawAccretion(rec, count, cameraPass, resume); return; }
      const surface = rec.geometry.imageSurface, image = surface.canvas || (surface.asset ? surface.asset.load() : surface.fallback());
      let p = programs.image;
      if (surface.glazing) {
        if (!res.programs.glazingImage) {
          const define = "#version 300 es\n#define LEADED_GLASS";
          const glazed = compile(IMAGE_VS.replace("#version 300 es",define), IMAGE_FS.replace("#version 300 es",define), p.sourceUniforms.concat("uReliefMap","uEye","uFire","uSkyGain","uTime"));
          finishProgram(glazed); res.programs.glazingImage = glazed;
        }
        p = res.programs.glazingImage;
      }
      if (surface.nadir) {
        if (!res.programs.reliefImage) {
          const relief = compile(IMAGE_VS, IMAGE_FS.replace("#version 300 es", "#version 300 es\n#define RELIEF_PICTURE"), p.sourceUniforms.concat("uNadir"));
          finishProgram(relief);
          res.programs.reliefImage = relief;
        }
        p = res.programs.reliefImage;
      }
      const dynamic = surface.dynamic === true;
      let ready = dynamic ? image.readyState >= 2 && !image.seeking && image.videoWidth > 0 && image.videoHeight > 0
        && image.videoWidth <= 1280 && image.videoHeight <= 720 : surface.asset ? image.complete && image.naturalWidth : image.width && image.height;
      const source = dynamic ? image.currentSrc || image.src : "";
      if (dynamic && rec.imageBlocked && (rec.imageBlocked !== image || rec.imageBlockedSource !== source)) {
        rec.imageBlocked = null; rec.imageBlockedSource = ""; surface.mediaErrorCode = "";
      }
      if (dynamic && rec.imageBlocked) ready = false;
      gl.activeTexture(gl.TEXTURE6);
      try {
        if (!rec.imageTexture && ready) {
          rec.imageTexture = gl.createTexture();
          imageTextures++;
          gl.bindTexture(gl.TEXTURE_2D, rec.imageTexture);
          let upload = image;
          if (surface.nadir) {
            const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
            if (image.width > limit) {
              upload = document.createElement("canvas");
              upload.width = limit; upload.height = Math.round(image.height * limit / image.width);
              upload.getContext("2d").drawImage(image, 0, 0, upload.width, upload.height);
            }
          }
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, upload);
          if (dynamic) {
            rec.imageElement = image;
            rec.imageTime = image.currentTime;
            rec.imageSource = image.currentSrc;
            rec.imageWidth = image.videoWidth; rec.imageHeight = image.videoHeight;
          } else {
            // Mipmapped, so lettering seen from across a hall stays legible instead of sparkling.
            gl.generateMipmap(gl.TEXTURE_2D);
          }
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, dynamic ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } else {
          gl.bindTexture(gl.TEXTURE_2D, rec.imageTexture || res.matrixTexture);
          if (dynamic && ready && rec.imageTexture && (rec.imageElement !== image || rec.imageTime !== image.currentTime || rec.imageSource !== image.currentSrc
              || rec.imageWidth !== image.videoWidth || rec.imageHeight !== image.videoHeight)) {
            if (rec.imageWidth !== image.videoWidth || rec.imageHeight !== image.videoHeight)
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
            rec.imageElement = image;
            rec.imageTime = image.currentTime;
            rec.imageSource = image.currentSrc;
            rec.imageWidth = image.videoWidth; rec.imageHeight = image.videoHeight;
          }
        }
      } catch (error) {
        // Opaque file previews and media without CORS may play natively but cannot enter WebGL.
        // Keep the accessible player usable, and do not repeat the same forbidden upload each frame.
        if (!dynamic || error.name !== "SecurityError") throw error;
        if (rec.imageTexture) { gl.deleteTexture(rec.imageTexture); imageTextures--; rec.imageTexture = null; }
        rec.imageElement = null; rec.imageBlocked = image; rec.imageBlockedSource = source;
        surface.mediaErrorCode = "video-security"; ready = false;
        gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
      }
      gl.useProgram(p.prog);
      gl.uniformMatrix4fv(p.u.uViewProj, false, cameraPass ? viewProj : mirrorViewProj);
      gl.uniform4fv(p.u.uRect, surface.rect);
      if (surface.glazing) {
        const material = surface.glazing, eye = cameraPass ? pictureEye : mirrorEye;
        gl.activeTexture(gl.TEXTURE11);
        if (!rec.glazingTexture) {
          const map = material.map;
          rec.glazingTexture = gl.createTexture(); imageTextures++;
          gl.bindTexture(gl.TEXTURE_2D,rec.glazingTexture);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,map.w,map.h,0,gl.RGBA,gl.UNSIGNED_BYTE,map.bytes);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        } else gl.bindTexture(gl.TEXTURE_2D,rec.glazingTexture);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(p.u.uReliefMap,11); gl.uniform3f(p.u.uEye,eye.x,eye.y,eye.z);
        gl.uniform3fv(p.u.uFire,material.fire); gl.uniform1f(p.u.uSkyGain,material.sky);
        gl.uniform1f(p.u.uTime,pictureTime);
      }
      if (surface.nadir) gl.uniform2fv(p.u.uNadir, surface.nadir);
      gl.uniform1i(p.u.uImage, 6);
      gl.uniform1i(p.u.uReady, rec.imageTexture && (!dynamic || ready) ? 1 : 0);
      gl.uniform1i(p.u.uCutout, surface.cutout ? 1 : 0);
      gl.uniform1i(p.u.uSoft, surface.soft ? 1 : 0);
      gl.uniform1i(p.u.uBlend, blendPass ? 1 : 0);
      if (blendPass) gl.blendFunc(gl.SRC_ALPHA, surface.blend === "add" ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(p.u.uBright, surface.bright || 0);
      // Pictures, all but light added to the view, as dim as the scene asks (`pictureDim`).
      gl.uniform1f(p.u.uDim, surface.blend === "add" ? 1 : pictureDim);
      const g = rec.geometry, fogged = pictureFog ? 1 - (g.fogPierce || 0) * (g.fogKeep ? 1 : 1 - fogVeil) : 0;
      if (fogged > 0) {
        const eye = cameraPass ? pictureEye : mirrorEye, c = surface.blend === "add" ? NO_FOG : pictureFogColor;
        gl.uniform4f(p.u.uPictureFog, c[0], c[1], c[2], fogged);
        gl.uniform2f(p.u.uPictureFogRange, pictureFogA, pictureFogB); gl.uniform3f(p.u.uPictureEye, eye.x, eye.y, eye.z);
      } else gl.uniform4f(p.u.uPictureFog, 0, 0, 0, 0);
      applyCutaway(p, rec.geometry);
      gl.uniform1f(p.u.uClipMaxY, Math.min(rec.geometry.cutawayPreserve ? 1e6 : cutawayMaxY, rec.geometry.clipMaxY ?? 1e6));
      gl.bindVertexArray(rec.mesh.vao);
      drawPart(rec.mesh, 0, rec.mesh.count, count);
      gl.activeTexture(gl.TEXTURE0);
      gl.useProgram(resume.prog);
    };
    const drawBlended = (cull) => {
      if (!blendRecords.length) return;
      gl.useProgram(programs.mesh.prog);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      blendPass = true;
      drawParts("mesh", "mesh", true, cull);
      blendPass = false;
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    };
    // `plain`: the frame is one the plain variant can shade (the camera's pass, no Matrix wave). The pass then goes
    // through it when it can shade every pane there is, so the panes keep their order: glass is see-through layers,
    // each fragment shaded and none hidden by depth, and the full shader's Matrix tests are most of what a layer
    // costs.
    const drawGlass = (cull, plain = false) => {
      if (!glassRecords.length) return;
      for (let i = 0; plain && i < glassRecords.length; i++) {
        const rec = glassRecords[i], g = rec.geometry;
        if (!rec.mesh || !rec.mesh.plainGlass || rec.living && !rec.livingClear || g.matrixCave || g.portalSurface || g.lakeBody || g.imageSurface) plain = false;
      }
      const name = plain ? "plain" : "mesh", mesh = programs[name];
      gl.useProgram(mesh.prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      glassPass = true;
      gl.cullFace(gl.FRONT);
      drawParts("mesh", name, true, cull);
      gl.cullFace(gl.BACK);
      drawParts("mesh", name, true, cull);
      glassPass = false;
      gl.uniform1f(mesh.u.uGlass, 1);
      gl.uniform2f(mesh.u.uLightBeam, 0, 0);
      mesh.glass = 1;
      mesh.lightBeam = mesh.roundBeam = 0;
      if (plain) gl.useProgram(programs.mesh.prog);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    };
    // The camera pass draws only the in-frustum front of each record; shadow and mirror draw all.
    // 1 draws only the records the plain variant can shade, -1 only the others, 0 all.
    let plainFilter = 0;
    // A lower-tier reflection keeps the large physical world and every character. Camera and shadow order stay untouched: selected
    // instance runs read the existing buffer through a temporary base offset, restored before another pass.
    const captureInstanceVisible = (rec, index) => {
      const minimum = cameraFeedCapture && !cameraFeedRoom ? cameraFeedDetail === 3 ? 0.08 : cameraFeedDetail === 2 ? 0.25 : cameraFeedDetail === 1 ? 0.65 : 1.25 : 1.25;
      if (!rec.batch) {
        const s = rec.spheres, o = index * 4;
        const radius = s[o + 3] - CULL_MARGIN - (rec.geometry.lakeWaves ? 0.18 : 0);
        return (radius >= minimum || rec.geometry.characterPart === true || cameraFeedCapture && rec.geometry.cameraFeedKeep
          || cameraFeedRoom && rec.geometry.architectRoom) && slotInFrustum(s, o, MIRROR_FRUSTUM);
      }
      const b = boundsOf(rec.geometry), d = rec.batch.instanceData, o = index * INSTANCE_FLOATS;
      const x = d[o] * b.center[0] + d[o + 4] * b.center[1] + d[o + 8] * b.center[2] + d[o + 12];
      const y = d[o + 1] * b.center[0] + d[o + 5] * b.center[1] + d[o + 9] * b.center[2] + d[o + 13];
      const z = d[o + 2] * b.center[0] + d[o + 6] * b.center[1] + d[o + 10] * b.center[2] + d[o + 14];
      const scale = Math.max(d[o] * d[o] + d[o + 1] * d[o + 1] + d[o + 2] * d[o + 2],
        d[o + 4] * d[o + 4] + d[o + 5] * d[o + 5] + d[o + 6] * d[o + 6],
        d[o + 8] * d[o + 8] + d[o + 9] * d[o + 9] + d[o + 10] * d[o + 10]);
      const radius = b.radius * Math.sqrt(scale);
      return (radius >= minimum || rec.geometry.characterPart === true || cameraFeedCapture && rec.geometry.cameraFeedKeep
        || cameraFeedRoom && rec.geometry.architectRoom) && sphereInFrustum(x, y, z, radius + CULL_MARGIN, MIRROR_FRUSTUM);
    };
    const drawCaptureRuns = (part, rec, first, count, instances, fullDetail=false) => {
      let shifted = false;
      try {
        let start = -1;
        for (let i = 0; i <= instances; i++) {
          const visible = i < instances && (fullDetail ? rec.mirrorMask[i] : captureInstanceVisible(rec, i));
          if (visible && start < 0) start = i;
          if (!visible && start >= 0) {
            if (start) {
              bindInstanceAttribs(rec.instanceBuffer, rec.instanceFirst + start, false);
              shifted = true;
            }
            drawPart(part, first, count, i - start);
            start = -1;
          }
        }
      } finally {
        if (shifted) bindInstanceAttribs(rec.instanceBuffer, rec.instanceFirst, false);
      }
    };
    const drawParts = (kind, useProgram, excludeMirror = false, cull = false, matrixStage = 0) => {
      // The depth pre-pass's and the plain variant's programs take every per-draw setting the mesh program does.
      const meshPass = useProgram === "mesh" || useProgram === "depth" || useProgram === "plain";
      const drawRecords = cameraFeedSource?.captureRecords || (kind === "line" ? lineRecords : stageRecords[matrixStage]
        || (glassPass ? glassRecords : blendPass ? blendRecords : activeRecords));
      for (let i = 0; i < drawRecords.length; i++) {
        const rec = drawRecords[i], g = rec.geometry, program = programs[useProgram];
        if (g.architectFeedOnly && !cameraFeedRoom) continue;
        if ((g.cameraFeedSource || null) !== cameraFeedSource) continue;
        if (cameraFeedCapture && (g.reflector || g.mirrorSource || g.architectRoom && !cameraFeedRoom || g.lightBeam)) continue;
        if (g.mirrorRippleOnly) continue;
        // Observatory TVs reuse their captured textures; keep their images and per-instance flashes in cheap mirrors too.
        if (reducedCapture && (g.projective || (cameraFeedCapture
          ? g.imageSurface && !g.imageSurface.atlas && !g.cameraFeedPicture && !(cameraFeedRoom && g.architectRoom && g.imageSurface.feed)
          : g.sway || g.foliageVisibility === false || g.imageSurface && !(g.architectRoom && g.imageSurface.feed)))) continue;
        if (captureProfile) captureGeometry = g;
        const part = rec[kind], n = cameraFeedCapture ? rec.batch && rec.batch.drawInstanceCount !== undefined ? rec.batch.drawInstanceCount : rec.count
          : rec.batch && rec.batch.drawInstanceCount !== undefined ? rec.drawCount : cull ? rec.drawCount : excludeMirror ? rec.mirrorCount : rec.viewCount;
        if (!part || !n) continue;
        let first = 0, count = part.count;
        if (plainFilter) {
          const plain = rec.living && !rec.livingClear || g.matrixCave || g.portalSurface || g.lakeBody || g.imageSurface ? 0 : part.plainCount;
          if (plainFilter > 0) count = plain;
          else {
            first = plain;
            count -= plain;
          }
          if (!count) continue;
        }
        if (cull && rec.offscreen) continue;
        if (kind === "mesh" && useProgram === "shadow" && g.castShadow === false) continue;
        if (useProgram === "shadow" ? !rec.lightVisible || shadowSubset && rec.shadowStatic !== (shadowSubset === 1) : !cull && !rec.mirrorVisible) continue;
        // Only the camera pass (the culled one) shows the authored face; a capture never sees the mirror itself.
        if (excludeMirror && (rec === mirror.record && (!cull || mirror.portal || mirrorPaneReady()) || g.mirrorSource && (!cull || environment.ready && environment.tex))) continue;
        // Tiny first-use shards keep their authored material until a readable shard initializes the shared cube.
        // A glossy reflector has no face of its own: it only adds its reflection (`drawReflectors`).
        if (g.reflector && g.gloss) continue;
        if (g.reflector && (reflectorPass === null || rec === reflectorPass)) {
          // An uncaptured pane keeps its authored face until its first reflection arrives.
          const fallback = reflectorPass === null && qualityName !== "high" && !reflectorTargets.get(g)?.valid;
          if (!fallback) continue;
        }
        if (meshPass && !g.glass !== !glassPass) continue;
        if (meshPass && !(g.imageSurface && g.imageSurface.blend) !== !blendPass) continue;
        // A record drawn by another stage's pass drops out before any per-record uniform moves.
        const stage = kind === "mesh" && meshPass ? g.matrixRevealBacking ? 1 : g.matrixGlyph ? 2 : g.glassOpacity ? 3 : 0 : 0;
        if (stage !== matrixStage) continue;
        applyCutaway(program, g);
        if(meshPass && program.u.uReceiveProjection){
          const receives=projection ? (g.receiveProjection===true ? 2 : (g.receiveProjection==="matte" || g.characterPart || g.meshRig ? 1 : 0)) : 0;
          if(program.receivesProjection!==receives){gl.uniform1i(program.u.uReceiveProjection,receives);program.receivesProjection=receives;}
        }
        const pierce = (g.fogPierce || 0) * (g.fogKeep ? 1 : 1 - fogVeil);
        if (pierce !== program.fogPierce && program.u.uFogPierce) {
          gl.uniform1f(program.u.uFogPierce, pierce);
          program.fogPierce = pierce;
        }
        if (glassPass) {
          const mesh = program;
          if (g.glass !== mesh.glass) {
            gl.uniform1f(mesh.u.uGlass, g.glass);
            mesh.glass = g.glass;
          }
          const beam = g.lightBeam || 0;
          const round = g.roundBeam ? 1 : 0;
          if (beam !== mesh.lightBeam || round !== mesh.roundBeam) {
            gl.uniform2f(mesh.u.uLightBeam, beam, round);
            mesh.roundBeam = round;
            mesh.lightBeam = beam;
          }
        }
        const objectClip = g.clipPlane || NO_OBJECT_CLIP;
        if (objectClip !== program.objectClip) {
          gl.uniform4fv(program.u.uObjectClip, objectClip);
          program.objectClip = objectClip;
        }
        if (rigMode && kind === "mesh") applyRig(program, rec, useProgram === "shadow" ? 2 : cull ? 1 : 3);
        if (useProgram === "shadow") shadowDraws++;
        if (useProgram === "shadow" && g.imageSurface?.atlas) {
          // Ordinary shadow bytes stay unchanged. Only silhouette cards need their alpha-tested shadow shader.
          const p = programs.foliageShadow;
          gl.useProgram(p.prog);
          gl.uniformMatrix4fv(p.u.uLightViewProj, false, lightViewProj);
          gl.uniform1f(p.u.uClipMinY, g.clipMinY ?? -1e6);
          gl.uniform4fv(p.u.uObjectClip, objectClip);
          bindCanvasSurface(rec, p);
          gl.bindVertexArray(part.vao);
          countDraw(count, n);
          if (part.index) gl.drawElementsInstanced(gl.TRIANGLES, count, part.index, first * part.indexSize, n);
          else gl.drawArraysInstanced(gl.TRIANGLES, first, count, n);
          gl.useProgram(program.prog);
          continue;
        }
        if (kind === "mesh" && meshPass) {
          if (g.imageSurface && (g.imageSurface.glazing || !g.imageSurface.canvas && !g.imageSurface.atlas)) { drawImageSurface(rec, n, cull, program); continue; }
          if (blendPass) gl.blendFunc(gl.SRC_ALPHA, g.imageSurface.blend === "add" ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
          bindCanvasSurface(rec, program);
          const mesh = program, glyph = stage === 1 ? 3 : stage === 2 ? 1 : g.matrixLocalGlyphSurface ? 2 : 0, cave = g.matrixCave || 0;
          if (glyph !== mesh.matrixGlyph) {
            gl.uniform1f(mesh.u.uMatrixGlyph, glyph);
            mesh.matrixGlyph = glyph;
          }
          if (stage === 2) gl.uniform1f(mesh.u.uMatrixGlyphOpacity, g.matrixGlyphOpacity ?? 1);
          const glassOpacity = g.glassOpacity || 0;
          if (glassOpacity !== mesh.glassOpacity) {
            gl.uniform1f(mesh.u.uGlassOpacity, glassOpacity);
            mesh.glassOpacity = glassOpacity;
          }
          const glassGrazing = g.glassGrazing ?? 1;
          if (glassGrazing !== mesh.glassGrazing) {
            gl.uniform1f(mesh.u.uGlassGrazing, glassGrazing);
            mesh.glassGrazing = glassGrazing;
          }
          const frost = g.frostZ || null;
          if (frost !== mesh.frostZ) {
            gl.uniform2f(mesh.u.uFrostZ, frost ? frost[0] : 0, frost ? frost[1] : 0);
            mesh.frostZ = frost;
          }
          const chrome = g.tintedMetal ? -g.tintedMetal : g.chrome || 0;
          if (chrome !== mesh.chrome) {
            gl.uniform1f(mesh.u.uChrome, chrome);
            mesh.chrome = chrome;
          }
          if (cave !== mesh.matrixCave) {
            gl.uniform1f(mesh.u.uMatrixCave, cave);
            mesh.matrixCave = cave;
          }
        }
        if (kind === "mesh") {
          if (meshPass) {
            const body = g.lakeBody;
            if (body && body[2] > 0) {
              gl.uniform4f(program.u.uLakeBodyShape, body[0], body[1], body[2], body[3]);
              gl.uniform4f(program.u.uLakeBodyBend, body[4], body[5], body[6], body[7]);
              program.lakeBody = body;
            } else if (program.lakeBody !== null) {
              gl.uniform4f(program.u.uLakeBodyShape, 0, 0, 0, 0);
              gl.uniform4f(program.u.uLakeBodyBend, 0, 0, 0, 0);
              program.lakeBody = null;
            }
            // Lake dressing a geometry sets once: the arrays stay untouched after creation.
            const waveEnd = g.lakeWaveEnd || null;
            if (waveEnd !== program.lakeWaveEnd) {
              if (waveEnd) gl.uniform4fv(program.u.uLakeWaveEnd, waveEnd);
              else gl.uniform4f(program.u.uLakeWaveEnd, 0, 0, 0, 1);
              program.lakeWaveEnd = waveEnd;
            }
            const curve = g.lakeFlowCurve, flow = g.lakeFlow, flowEnabled = curve ? 2 : flow ? 1 : 0;
            if (flowEnabled !== program.lakeFlowEnabled) {
              gl.uniform1f(program.u.uLakeFlowEnabled, flowEnabled);
              program.lakeFlowEnabled = flowEnabled;
            }
            if (curve) {
              gl.uniform4fv(program.u.uLakeFlowU, curve);
              gl.uniform4f(program.u.uLakeFlowV, 0, 0, 0, 0);
            } else if (flow) {
              gl.uniform4f(program.u.uLakeFlowU, flow[0], flow[1], flow[2], flow[3]);
              gl.uniform4f(program.u.uLakeFlowV, flow[4], flow[5], flow[6], flow[7]);
            }
            const charge = g.lakeCharge, chargeRise = g.lakeChargeRise || 0;
            if (chargeRise !== program.lakeChargeRise) {
              gl.uniform1f(program.u.uLakeChargeRise, chargeRise);
              program.lakeChargeRise = chargeRise;
            }
            if (charge) {
              gl.uniform4f(program.u.uLakeCharge, charge[0], charge[1], charge[2], charge[3]);
              gl.uniform2f(program.u.uLakeChargeCenter, charge[4], charge[5]);
              program.lakeCharge = charge;
            } else if (program.lakeCharge) {
              gl.uniform4f(program.u.uLakeCharge, 0, 0, 0, 0);
              program.lakeCharge = null;
            }
            const lakeOcclude = g.lakeOcclude;
            if (lakeOcclude) {
              gl.uniform4fv(program.u.uLakeOcclude, lakeOcclude);
              program.lakeOcclude = lakeOcclude;
            } else if (program.lakeOcclude) {
              gl.uniform4f(program.u.uLakeOcclude, 0, 0, 0, 0);
              program.lakeOcclude = null;
            }
            const waves = g.lakeWaves, waveCount = waves ? waves.count : 0;
            if (waveCount !== program.lakeWaveCount) {
              gl.uniform1i(program.u.uLakeWaveCount, waveCount);
              program.lakeWaveCount = waveCount;
            }
            if (waveCount) gl.uniform4fv(program.u.uLakeWaves, waves.data);
            if (program.lakeClear !== g.lakeClear) {
              if(g.lakeClear) gl.uniform4fv(program.u.uLakeClear,g.lakeClear);
              else gl.uniform4f(program.u.uLakeClear,0,0,0,0);
              program.lakeClear=g.lakeClear;
            }
            if (waves?.basin) gl.uniform3fv(program.u.uLakeBasin,waves.basin);
            else if (program.basin) gl.uniform3f(program.u.uLakeBasin,0,0,0);
            program.basin=!!waves?.basin;
            if (waves) {
              gl.uniform4fv(program.u.uLakeSurface, waves.surface);
              gl.uniform4fv(program.u.uLakeSuction, waves.suction);
              program.lakeSurface = waves;
            } else if (program.lakeSurface !== null) {
              gl.uniform4f(program.u.uLakeSurface, 0, 0, 0, 0);
              gl.uniform4f(program.u.uLakeSuction, 0, 0, 0, 0);
              program.lakeSurface = null;
            }
          }
          // The mirror's authored face, drawn while its pane cannot be, drains with the Matrix reveal as the pane does.
          const minimumY = rec === mirror.record && mirror.reveal > 0 && useProgram !== "shadow" ? Math.max(g.clipMinY ?? -1e6, mirrorRevealFloor())
            : g.clipMinY ?? -1e6, maximumY = Math.min(g.cutawayPreserve ? 1e6 : cutawayMaxY, g.clipMaxY ?? 1e6);
          if (minimumY !== program.clipMinY) {
            gl.uniform1f(program.u.uClipMinY, minimumY);
            program.clipMinY = minimumY;
          }
          if (maximumY !== program.clipMaxY) {
            gl.uniform1f(program.u.uClipMaxY, maximumY);
            program.clipMaxY = maximumY;
          }
          const voxel = rec.mesh.voxel;
          if (meshPass && voxel !== program.voxel) {
            if (voxel) gl.uniform4fv(program.u.uVoxel, voxel);
            else gl.uniform4f(program.u.uVoxel, 0, 0, 0, 0);
            program.voxel = voxel;
          }
          const sway = g.sway || 0, swing = g.swing || 0;
          if (meshPass && sway !== program.sway) {
            gl.uniform1f(program.u.uSway, sway);
            program.sway = sway;
          }
          if (meshPass && swing !== program.swing) {
            gl.uniform1f(program.u.uSwing, swing);
            program.swing = swing;
          }
          const projective = g.projective ? 1 : 0, slab = g.clipSlab || NO_OBJECT_SLAB;
          if (meshPass && projective !== program.projective) {
            gl.uniform1f(program.u.uProjective, projective);
            program.projective = projective;
          }
          if (meshPass && (slab !== program.objectSlab || g.lakeFlow)) {
            gl.uniform4fv(program.u.uObjectSlab, slab);
            program.objectSlab = slab;
          }
          const slab2 = g.clipSlab2 || NO_OBJECT_SLAB;
          if (meshPass && slab2 !== program.objectSlab2) {
            gl.uniform4fv(program.u.uObjectSlab2, slab2);
            program.objectSlab2 = slab2;
          }
        }
        if (kind === "line") {
          const line = programs.line, maximumY = g.cutawayPreserve ? 1e6 : cutawayMaxY, lineWidth = part.width * dpr;
          if (maximumY !== line.clipMaxY) {
            gl.uniform1f(line.u.uClipMaxY, maximumY);
            line.clipMaxY = maximumY;
          }
          if (lineWidth !== line.lineWidth) {
            gl.uniform1f(line.u.uWidth, lineWidth);
            line.lineWidth = lineWidth;
          }
        }
        // Surface overlays stay above their backing at distant zooms in both color passes; shadow depth and later
        // ordinary meshes stay unchanged.
        const offset = kind === "mesh" && meshPass && g.depthOffset;
        if (offset) {
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(0, -4);
        }
        const trim = excludeMirror && !cull && rec.trimMirror && n > 1;
        if (reducedCapture || trim) {
          gl.bindVertexArray(part.vao);
          drawCaptureRuns(part, rec, first, count, n,!reducedCapture);
          if (offset) gl.disable(gl.POLYGON_OFFSET_FILL);
          continue;
        }
        gl.bindVertexArray(part.vao);
        drawPart(part, first, count, n);
        if (offset) gl.disable(gl.POLYGON_OFFSET_FILL);
      }
    };
    // Celestial rays depend only on orientation: strip translation before inversion to avoid altitude-dependent
    // cancellation in the star shader.
    const skyInverse = (out, projection, cameraView) => {
      out.set(cameraView);
      out[12] = out[13] = out[14] = 0;
      mat4.multiply(out, projection, out);
      mat4.invert(out, out);
    };
    const drawSky = (inv, eyeHeight) => {
      captureGeometry = null;
      const p = programs.sky;
      gl.useProgram(p.prog);
      gl.uniformMatrix4fv(p.u.uInvViewProj, false, inv);
      gl.uniform1f(p.u.uHazeDrop, BL.daylight.hazeDropAt(eyeHeight) * skyHaze);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(false);
      gl.bindVertexArray(res.quadVao);
      countDraw(3, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
    };
    const renderMirrorCapture = (clear, sky, ground, direct, directStrength, ambientFloor, diffuseFloor, shadowStrength, shadowFloor, shadowBias, lx, ly, lz, sh, lights, lightCount, skyOn, fog, fogNear, fogFar, matrix, spotLight, blacklight, environmentFace = -1, target = mirror) => {
      const cube = environmentFace >= 0;
      if (target !== mirror) ensureReflectorTarget(target);
      else if (!cube) ensureMirrorTarget();
      extractFrustum(mirrorViewProj, MIRROR_FRUSTUM);
      markMirrorVisible(qualityName === "high" && target.record?.geometry.trimReflectionInstances && !cameraFeedCapture);
      // Every reflector shows in a reflection as its plain glass, but the one being captured.
      reflectorPass = target.record;
      const pg = programs;
      gl.bindFramebuffer(gl.FRAMEBUFFER, cube ? environment.fb : target.fb);
      if (cube) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + environmentFace, environment.tex, 0);
      const captureWidth = cube ? environment.size : target.renderWidth, captureHeight = cube ? environment.size : target.renderHeight;
      gl.viewport(0, 0, captureWidth, captureHeight);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, captureWidth, captureHeight);
      gl.clearColor(clear[0], clear[1], clear[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(pg.mesh.prog);
      gl.uniformMatrix4fv(pg.mesh.u.uViewProj, false, mirrorViewProj);
      gl.uniformMatrix4fv(pg.mesh.u.uLightViewProj, false, lightViewProj);
      gl.uniform3f(pg.mesh.u.uEye, mirrorEye.x, mirrorEye.y, mirrorEye.z);
      applyViewDirection(pg.mesh, mirrorProj, mirrorView);
      gl.uniform3f(pg.mesh.u.uLightDir, lx, ly, lz);
      gl.uniform3fv(pg.mesh.u.uSky, sky);
      gl.uniform3fv(pg.mesh.u.uGround, ground);
      gl.uniform3fv(pg.mesh.u.uSun, direct);
      gl.uniform1f(pg.mesh.u.uDirectStrength, directStrength);
      gl.uniform1f(pg.mesh.u.uAmbientFloor, ambientFloor);
      gl.uniform1f(pg.mesh.u.uRelit, relitGain); gl.uniform1i(pg.mesh.u.uRelitCount, relitCount);
      if (relitCount) { gl.uniform4fv(pg.mesh.u.uRelitA, relitA); gl.uniform1fv(pg.mesh.u.uRelitTop, relitTop); }
      gl.uniform1f(pg.mesh.u.uDiffuseFloor, diffuseFloor);
      gl.uniform1f(pg.mesh.u.uShadowStrength, shadowStrength);
      gl.uniform1f(pg.mesh.u.uShadowFloor, shadowFloor);
      gl.uniform1f(pg.mesh.u.uShadowBias, shadowBias);
      gl.uniform1f(pg.mesh.u.uShadowTexel, 1 / sh.size);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sh.tex);
      gl.uniform1i(pg.mesh.u.uShadow, 0);
      bindProjection(pg.mesh);
      bindMatrixTexture(pg.mesh);
      // The shader breaks on uLightCount, so lights past it are dead traffic.
      const captureLights = lightsInView(lights, lightCount, MIRROR_FRUSTUM);
      if (captureLights) gl.uniform4fv(pg.mesh.u.uLights, viewLights, 0, captureLights * 8);
      gl.uniform1i(pg.mesh.u.uLightCount, captureLights);
      gl.uniform4fv(pg.mesh.u.uSpotLight, spotUniform(spotLight));
      gl.uniform3fv(pg.mesh.u.uFog, fog);
      gl.uniform2f(pg.mesh.u.uFogRange, fogNear, fogFar);
      gl.uniform4f(pg.mesh.u.uBlacklight, blacklight ? blacklight[0] : 0, blacklight ? blacklight[1] : 0, blacklight ? blacklight[2] : 0, blacklight ? blacklight[3] : 0);
      // The mirror closes before the retreat reaches the pile; its reflection must still show the same partially
      // transformed world as the main view.
      gl.uniform4f(pg.mesh.u.uMatrixParams, matrix ? matrix.active : 0, matrix ? matrix.radius : 0, matrix ? matrix.time : 0, matrix ? matrix.density : 0);
      gl.uniform1i(pg.mesh.u.uMatrixSamples, cube ? 1 : Math.max(1, mirrorDebug.samples));
      if (matrix) gl.uniform3fv(pg.mesh.u.uMatrixOrigin, matrix.origin);
      else gl.uniform3f(pg.mesh.u.uMatrixOrigin, 0, 0, 0);
      gl.uniform4fv(pg.mesh.u.uMatrixCaves, matrix && matrix.caves || NO_MATRIX_CAVES);
      gl.uniform4fv(pg.mesh.u.uMatrixCaveBounds, matrix && matrix.caveBounds || NO_MATRIX_CAVES);
      gl.uniform1f(pg.mesh.u.uMatrixCaveNear, matrix && matrix.caveBounds ? matrix.caveNear : FOG_OFF);
      gl.uniform1f(pg.mesh.u.uMatrixPermanentCave, matrix ? matrix.permanentCave || 0 : 0);
      gl.uniform4fv(pg.mesh.u.uMatrixPermanentPlane, matrix && matrix.permanentPlane || NO_MATRIX_PLANE);
      gl.uniform4fv(pg.mesh.u.uMatrixPermanentAperture, matrix && matrix.permanentAperture || DEFAULT_MATRIX_APERTURE);
      gl.uniform1f(pg.mesh.u.uMatrixLivingGlobal, matrix ? matrix.livingGlobal ?? 1 : 1);
      pg.mesh.matrixNone = !matrix;
      const previousReducedCapture = reducedCapture;
      reducedCapture = cameraFeedCapture || cube || qualityName !== "high";
      try {
      drawParts("mesh", "mesh", true);
      if (skyOn) drawSky(mirrorInvViewProj, mirrorEye.y);
      drawGlass(false);
      drawBlended(false);
      gl.useProgram(pg.mesh.prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawParts("mesh", "mesh", true, false, 1);
      drawParts("mesh", "mesh", true, false, 2);
      gl.depthMask(false);
      drawParts("mesh", "mesh", true, false, 3);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.useProgram(pg.line.prog);
      gl.uniformMatrix4fv(pg.line.u.uViewProj, false, mirrorViewProj);
      gl.uniform2f(pg.line.u.uViewport, captureWidth, captureHeight);
      gl.disable(gl.CULL_FACE);
      drawParts("line", "line", true);
      gl.enable(gl.CULL_FACE);
      } finally {
        reducedCapture = previousReducedCapture;
        reflectorPass = null;
      }
      if (target !== mirror) {
        target.viewProj.set(mirrorViewProj);
        target.valid = true;
        return;
      }
      if (cube) {
        environment.valid |= 1 << environmentFace;
        mirrorDebug.environmentFaces = environment.valid;
        mirrorDebug.environmentPassCount++;
        return;
      }
      mirrorDebug.reflectionOnlyCount = 0;
      for (let i = 0; i < activeRecords.length; i++) if (activeRecords[i] !== mirror.record) mirrorDebug.reflectionOnlyCount += activeRecords[i].cameraHiddenCount;
      mirrorCapturedViewProj.set(mirrorViewProj);
      // The texture and its projection stay paired at this size until the next completed capture:
      // a skipped pass (cadence, occlusion) must not sample it at the frame's new render dimensions.
      mirror.capturedWidth = captureWidth; mirror.capturedHeight = captureHeight;
      mirror.captureValid = mirrorDebug.captureValid = true;
      mirrorDebug.reflectionPassCount++;
      mirrorDebug.captureExcluded = true;
    };
    // The world height under which the Matrix reveal has drained the pane, from its foot up, as Canvas 2D clips it.
    const mirrorRevealFloor = () => {
      const w = mirror.node.world, bounds = boundsOf(mirror.geometry), min = bounds.min, max = bounds.max;
      const low = w[13] + Math.min(w[1] * min[0], w[1] * max[0]) + Math.min(w[5] * min[1], w[5] * max[1]) + Math.min(w[9] * min[2], w[9] * max[2]);
      const high = w[13] + Math.max(w[1] * min[0], w[1] * max[0]) + Math.max(w[5] * min[1], w[5] * max[1]) + Math.max(w[9] * min[2], w[9] * max[2]);
      return low + (high - low) * mirror.reveal;
    };
    // Whether the reflective pane draws this frame; until its first capture is ready, the camera pass
    // draws the mirror's authored face instead, as uncaptured reflectors keep theirs.
    const mirrorPaneReady = () => !mirror.portal && mirror.frontFacing && !!(mirror.record && mirror.record.mesh)
      && !!mirror.tex && mirror.programReady && mirror.captureValid;
    const drawMirrorSurface = (camera) => {
      const rec = mirror.record, part = rec && rec.mesh, pg = mirror.program;
      mirrorDebug.ripples = 0;
      mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
      const pane = mirrorPaneReady();
      if (!mirror.node) return;
      if (pane) {
        gl.useProgram(pg.prog);
        gl.uniform1f(pg.u.uClipMaxY, cutawayMaxY);
        applyCutaway(pg, rec.geometry);
        gl.uniformMatrix4fv(pg.u.uViewProj, false, viewProj);
        gl.uniformMatrix4fv(pg.u.uReflectionViewProj, false, mirrorCapturedViewProj);
        gl.uniformMatrix4fv(pg.u.uMirrorWorld, false, mirror.node.world);
        gl.uniform1f(pg.u.uShard, 0);
        gl.uniform2f(pg.u.uReflectionScale, mirror.capturedWidth / mirror.width, mirror.capturedHeight / mirror.height);
        gl.uniform3f(pg.u.uTint, 0.56, 0.62, 0.67);
        gl.uniform1f(pg.u.uPortal, mirror.portal ? 1 : 0);
        gl.uniform1f(pg.u.uReveal, mirror.reveal);
        gl.uniform1f(pg.u.uRippleOnly, 0);
        gl.uniform4f(pg.u.uGloss, 0, 0, 0, 0);
        const tint = mirror.node.rippleTint;
        gl.uniform3f(pg.u.uCrestTint, tint ? tint[0] : -1, tint ? tint[1] : 0, tint ? tint[2] : 0);
        const ripples = mirror.node.mirrorRipples, body = mirror.node.mirrorBody;
        mirrorDebug.ripples = ripples ? ripples.active : 0;
        gl.uniform1i(pg.u.uRippleActive, mirrorDebug.ripples);
        gl.uniform1f(pg.u.uRippleTime, body ? body.time : ripples ? ripples.time : 0);
        gl.uniform4fv(pg.u.uRipples, ripples ? ripples.waves : NO_MIRROR_RIPPLES);
        const bodyActive = body && (body.contacts || body.active);
        gl.activeTexture(gl.TEXTURE4);
        if (bodyActive) {
          // One bounded silhouette atlas belongs to the mirror for its lifetime.
          // Contacts rebuild it at their capped cadence; moving wave ages are uniforms.
          if (!mirror.bodyTex) {
            mirror.bodyTex = createTexture(body.width, body.height * body.layers, gl.RGBA8, gl.LINEAR);
            mirrorDebug.resources++;
          }
          gl.bindTexture(gl.TEXTURE_2D, mirror.bodyTex);
          if (mirror.bodyState !== body || mirror.bodyVersion !== body.version) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, body.width, body.height * body.layers, gl.RGBA, gl.UNSIGNED_BYTE, body.pixels);
            mirror.bodyState = body;
            mirror.bodyVersion = body.version;
          }
          const bounds = boundsOf(mirror.node.geometry);
          gl.uniform4f(pg.u.uBodyBounds, bounds.min[0], bounds.min[1], bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
          gl.uniform2f(pg.u.uBodyTexel, 1 / body.width, 1 / body.height);
          mirrorDebug.bodyContacts = body.contacts;
          mirrorDebug.bodyWaves = body.active;
        } else gl.bindTexture(gl.TEXTURE_2D, mirror.bodyTex || res.matrixTexture);
        gl.uniform1i(pg.u.uBodyField, 4);
        gl.uniform1i(pg.u.uBodyContacts, mirrorDebug.bodyContacts);
        gl.uniform1i(pg.u.uBodyActive, mirrorDebug.bodyWaves);
        gl.uniform4fv(pg.u.uBodyWaves, body ? body.waves : NO_MIRROR_BODY_WAVES);
        bindMatrixTexture(pg);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, mirror.tex);
        gl.uniform1i(pg.u.uReflection, 2);
        gl.bindVertexArray(part.vao);
        const query = !mirror.queryPending;
        if (query) {
          if (!mirror.query) mirror.query = gl.createQuery();
          gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, mirror.query);
        }
        drawPart(part, 0, part.count, rec.count);
        if (query) {
          gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
          mirror.queryPending = true;
        }
        mirrorDebug.surfaceDrawn = true;
      }
      // Every shard reflects its own physical orientation through this shared
      // environment. No shard owns a scene pass, texture or framebuffer.
      if (mirror.shards && environment.ready && environment.tex) {
        const shardProgram = environment.program;
        gl.useProgram(shardProgram.prog);
        gl.uniform1f(shardProgram.u.uClipMaxY, cutawayMaxY);
        applyCutaway(shardProgram);
        gl.uniformMatrix4fv(shardProgram.u.uViewProj, false, viewProj);
        gl.uniform1f(shardProgram.u.uShard, 1);
        gl.uniform3f(shardProgram.u.uEye, camera.position.x, camera.position.y, camera.position.z);
        applyViewDirection(shardProgram, proj, view);
        gl.uniform3f(shardProgram.u.uTint, 0.56, 0.62, 0.67);
        gl.activeTexture(gl.TEXTURE5);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, environment.tex);
        gl.uniform1i(shardProgram.u.uEnvironment, 5);
        for (const shard of activeRecords) {
          if (!shard.geometry.mirrorSource || !shard.mesh || !shard.drawCount || shard.offscreen) continue;
          applyCutaway(shardProgram, shard.geometry);
          gl.bindVertexArray(shard.mesh.vao);
          drawPart(shard.mesh, 0, shard.mesh.count, shard.drawCount);
          mirrorDebug.shardsDrawn += shard.drawCount;
        }
      }
      gl.activeTexture(gl.TEXTURE0);
    };
    // Each reflector facing the eye draws its own last capture, through the matrix it was captured with, and its
    // ripples in its crest tint.
    const drawReflectors = (camera) => {
      if (!reflectorNodes.length || !mirror.programReady) return;
      const pg = mirror.program;
      gl.useProgram(pg.prog);
      gl.uniform1f(pg.u.uClipMaxY, cutawayMaxY);
      gl.uniformMatrix4fv(pg.u.uViewProj, false, viewProj);
      gl.uniform1f(pg.u.uShard, 0);
      gl.uniform3f(pg.u.uTint, 0.56, 0.62, 0.67);
      gl.uniform1f(pg.u.uPortal, 0);
      gl.uniform1f(pg.u.uReveal, 0);
      gl.uniform1f(pg.u.uRippleOnly, 0);
      gl.uniform1i(pg.u.uBodyContacts, 0);
      gl.uniform1i(pg.u.uBodyActive, 0);
      gl.uniform4fv(pg.u.uBodyWaves, NO_MIRROR_BODY_WAVES);
      bindMatrixTexture(pg);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
      gl.uniform1i(pg.u.uBodyField, 4);
      gl.activeTexture(gl.TEXTURE2);
      gl.uniform1i(pg.u.uReflection, 2);
      for (const node of reflectorNodes) {
        const t = reflectorTargets.get(node.geometry), rec = t && t.record, w = node.world;
        if (!rec || !rec.mesh || !rec.drawCount || rec.offscreen || !t.valid) continue;
        if ((camera.position.x - w[12]) * w[8] + (camera.position.y - w[13]) * w[9] + (camera.position.z - w[14]) * w[10] <= 0) continue;
        applyCutaway(pg, rec.geometry);
        gl.uniformMatrix4fv(pg.u.uReflectionViewProj, false, t.viewProj);
        gl.uniformMatrix4fv(pg.u.uMirrorWorld, false, w);
        // A glossy one adds its reflection over what is already drawn there, writing no depth.
        const gloss = rec.geometry.gloss || 0;
        gl.uniform4f(pg.u.uGloss, camera.position.x, camera.position.y, camera.position.z, gloss);
        if (gloss) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
        gl.uniform2f(pg.u.uReflectionScale, t.renderWidth / t.size, t.renderHeight / t.size);
        const tint = node.rippleTint, ripples = node.mirrorRipples, body = node.mirrorBody;
        const bodyActive = body && (body.contacts || body.active);
        gl.activeTexture(gl.TEXTURE4);
        if (bodyActive) {
          if (!rec.rippleBodyTexture) {
            rec.rippleBodyTexture = createTexture(body.width, body.height * body.layers, gl.RGBA8, gl.LINEAR);
            rippleBodyTextures++;
          }
          gl.bindTexture(gl.TEXTURE_2D, rec.rippleBodyTexture);
          if (rec.rippleBodyState !== body || rec.rippleBodyVersion !== body.version) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, body.width, body.height * body.layers, gl.RGBA, gl.UNSIGNED_BYTE, body.pixels);
            rec.rippleBodyState = body; rec.rippleBodyVersion = body.version;
          }
          const bounds = boundsOf(node.geometry);
          gl.uniform4f(pg.u.uBodyBounds, bounds.min[0], bounds.min[1], bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
          gl.uniform2f(pg.u.uBodyTexel, 1 / body.width, 1 / body.height);
        } else gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
        gl.uniform1i(pg.u.uBodyContacts, bodyActive ? body.contacts : 0);
        gl.uniform1i(pg.u.uBodyActive, bodyActive ? body.active : 0);
        gl.uniform4fv(pg.u.uBodyWaves, body ? body.waves : NO_MIRROR_BODY_WAVES);
        gl.activeTexture(gl.TEXTURE2);
        gl.uniform3f(pg.u.uCrestTint, tint ? tint[0] : -1, tint ? tint[1] : 0, tint ? tint[2] : 0);
        gl.uniform1i(pg.u.uRippleActive, ripples ? ripples.active : 0);
        gl.uniform1f(pg.u.uRippleTime, bodyActive ? body.time : ripples ? ripples.time : 0);
        gl.uniform4fv(pg.u.uRipples, ripples ? ripples.waves : NO_MIRROR_RIPPLES);
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.bindVertexArray(rec.mesh.vao);
        drawPart(rec.mesh, 0, rec.mesh.count, rec.viewCount);
        if (gloss) { gl.disable(gl.BLEND); gl.depthMask(true); }
      }
      // The passes after this one bind their inputs to unit 0.
      gl.activeTexture(gl.TEXTURE0);
    };
    const drawRippleSurfaces = () => {
      let started = false;
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        if (!rec.geometry.mirrorRippleOnly || !rec.mesh || !rec.drawCount || rec.offscreen) continue;
        const node = rec.nodes[0], ripples = node.mirrorRipples, body = node.mirrorBody;
        const bodyActive = body && (body.contacts || body.active);
        if (!ripples?.active && !bodyActive) continue;
        if (!started) {
          if (!ensureMirrorProgram()) return;
          const pg = mirror.program;
          gl.useProgram(pg.prog);
          gl.uniform1f(pg.u.uClipMaxY, cutawayMaxY);
          applyCutaway(pg);
          gl.uniformMatrix4fv(pg.u.uViewProj, false, viewProj);
          gl.uniformMatrix4fv(pg.u.uReflectionViewProj, false, viewProj);
          gl.uniform1f(pg.u.uShard, 0);
          gl.uniform1f(pg.u.uPortal, 0);
          gl.uniform1f(pg.u.uReveal, 0);
          gl.uniform1f(pg.u.uRippleOnly, 1);
          gl.uniform4f(pg.u.uGloss, 0, 0, 0, 0);
          bindMatrixTexture(pg);
          // The shared program's inactive samplers still need complete
          // bindings; this does not allocate or capture any reflection.
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
          gl.uniform1i(pg.u.uReflection, 2);
          gl.uniform1i(pg.u.uBodyField, 4);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          started = true;
        }
        const pg = mirror.program;
        applyCutaway(pg, rec.geometry);
        gl.activeTexture(gl.TEXTURE4);
        if (bodyActive) {
          if (!rec.rippleBodyTexture) {
            rec.rippleBodyTexture = createTexture(body.width, body.height * body.layers, gl.RGBA8, gl.LINEAR);
            rippleBodyTextures++;
          }
          gl.bindTexture(gl.TEXTURE_2D, rec.rippleBodyTexture);
          if (rec.rippleBodyState !== body || rec.rippleBodyVersion !== body.version) {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, body.width, body.height * body.layers, gl.RGBA, gl.UNSIGNED_BYTE, body.pixels);
            rec.rippleBodyState = body; rec.rippleBodyVersion = body.version;
          }
          const bounds = boundsOf(node.geometry);
          gl.uniform4f(pg.u.uBodyBounds, bounds.min[0], bounds.min[1], bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1]);
          gl.uniform2f(pg.u.uBodyTexel, 1 / body.width, 1 / body.height);
        } else gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
        gl.uniform1i(pg.u.uBodyContacts, bodyActive ? body.contacts : 0);
        gl.uniform1i(pg.u.uBodyActive, bodyActive ? body.active : 0);
        gl.uniform4fv(pg.u.uBodyWaves, body ? body.waves : NO_MIRROR_BODY_WAVES);
        gl.uniformMatrix4fv(pg.u.uMirrorWorld, false, node.world);
        gl.uniform1i(pg.u.uRippleActive, ripples ? ripples.active : 0);
        gl.uniform1f(pg.u.uRippleTime, bodyActive ? body.time : ripples ? ripples.time : 0);
        gl.uniform4fv(pg.u.uRipples, ripples ? ripples.waves : NO_MIRROR_RIPPLES);
        const tint = node.rippleTint;
        gl.uniform3f(pg.u.uCrestTint, tint ? tint[0] : -1, tint ? tint[1] : 0, tint ? tint[2] : 0);
        gl.bindVertexArray(rec.mesh.vao);
        drawPart(rec.mesh, 0, rec.mesh.count, rec.drawCount);
        rippleSurfaces += rec.drawCount; rippleWaves += ripples ? ripples.active : 0;
      }
      if (started) {
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
      }
    };
    const blit = (f) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.scene);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.resolve);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.drawBuffers(DRAW_COLOR);
      gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.readBuffer(gl.COLOR_ATTACHMENT1);
      gl.drawBuffers(DRAW_BRIGHT);
      gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.drawBuffers(DRAW_BOTH);
    };
    const fullscreen = (program, fb, w, h) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      gl.useProgram(program.prog);
      gl.bindVertexArray(res.quadVao);
      countDraw(3, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    let collectForRender = collect, cullForRender = writeCullSphere, uploadForRender = uploadInstances;
    // Rig mode is per-call opt-in: the director passes the scene's choice
    // explicitly every frame, so snapshot callers never inherit a live rig.
    const render = (root, camera, opts = {}, meshRigs = opts.meshRigs === true) => {
      // A context usually comes back within moments. Still gone after this many visible frames, the director's fallback takes over.
      if (lost && ++lostFrames > LOST_FRAMES && !failure) failure = new Error("WebGL context lost and not restored");
      if (lost || !pollPrograms()) return false;
      projection=opts.characterProjection || null;
      if(projection || res.projectionTexture){
        gl.activeTexture(gl.TEXTURE10);
        if(projection){
          if(!res.projectionTexture)res.projectionTexture=gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D,res.projectionTexture);
          if(projectionImage!==projection.map){
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,projection.map);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            projectionImage=projection.map;
          }
        }else{gl.deleteTexture(res.projectionTexture);res.projectionTexture=projectionImage=null;}
        gl.activeTexture(gl.TEXTURE0);
      }
      collectNear = camera.near;
      pictureEye = camera.position;
      pictureTime = Number.isFinite(opts.windTime) ? opts.windTime : performance.now() * .001;
      pictureDim = opts.pictureDim === undefined ? 1 : opts.pictureDim;
      // The scene's ancestor flags (matrix modes, camera/cutaway hides) were settled by the scene's update.
      memoFrame++;
      rigMode = !!meshRigs && !!rigPrograms && !rigFailure;
      if (rigMode && !pollRigPrograms()) { if (rigFailure) rigMode = false; else return false; }
      programs = rigMode ? rigPrograms : res.programs;
      // A previous surface may have been released since the last frame. Keep the active canvas sampler complete.
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture);
      gl.activeTexture(gl.TEXTURE0);
      collectForRender = rigMode ? collectRig : collect;
      cullForRender = rigMode ? writeRigCullSphere : writeCullSphere;
      uploadForRender = rigMode ? uploadRigInstances : uploadInstances;
      cutawayMaxY = opts.cutawayMaxY ?? 1e6;
      // This frame draws: last frame's counts are complete.
      publishInfo();
      glStats?.begin();
      cutawayFade = Math.max(0, Math.min(1, Number.isFinite(opts.cutawayFade) ? opts.cutawayFade : opts.birdsEyeCutaway ? 1 : 0));
      cutawayCloudY = opts.cutawayCloudY || 0;
      cutawayCloudMix = Math.max(0, Math.min(1, opts.cutawayCloudMix || 0));
      cutawayCount = Math.min(8, opts.cutawayRegionCount || 0);
      cutawayFrame++;
      for (let i = 0; i < cutawayCount; i++) {
        const r = opts.cutawayRegions[i], o = i * 4;
        cutawayRegions[o] = r.x; cutawayRegions[o + 1] = r.z; cutawayRegions[o + 2] = r.cos; cutawayRegions[o + 3] = r.sin;
        cutawayBounds[o] = r.halfWidth; cutawayBounds[o + 1] = r.halfDepth; cutawayBounds[o + 2] = r.y;
        cutawayBounds[o + 3] = Math.max(0, Math.min(1, r.mix === undefined ? 1 : r.mix));
      }
      const {
        light = DEFAULT_LIGHT,
        sky = DEFAULT_SKY,
        ground = DEFAULT_GROUND,
        sun = DEFAULT_SUN,
        sunDirection = light,
        direct = sun,
        directStrength = 1,
        ambientFloor = 0,
        diffuseFloor = 0,
        shadowStrength = 1,
        shadowFloor = 0,
        shadowBias = 0.0035,
        clear: clearOpt = DEFAULT_CLEAR,
        bloomStrength = 0.9,
        shadowCenter = DEFAULT_SHADOW_CENTER,
        shadowExtent = 13,
        horizon,
        zenith,
        skyMoonDisc = true,
        moon = DEFAULT_MOON,
        moonSun = sunDirection,
        stars = 0,
        starMatrix = DEFAULT_STAR_MATRIX,
        time = 0,
        lights,
        lightCount = 0,
        spotLight = NO_SPOT_LIGHT,
        fog = null,
        fogNear = 0,
        fogFar = 0,
        blacklight = null,
        matrix = null,
        clouds = 0,
        sea = null
      } = opts;
      skyHaze=opts.hazeDrop===undefined?1:opts.hazeDrop;
      relitGain = opts.relit === undefined ? 1 : opts.relit;
      relitCount = relitGain !== 1 && opts.relitBodies ? Math.min(RELIT_MAX, opts.relitCount || 0) : 0;
      for (let i = 0; i < relitCount; i++) {
        const b = opts.relitBodies, o = i * 5;
        relitA[i * 4] = b[o]; relitA[i * 4 + 1] = b[o + 1]; relitA[i * 4 + 2] = b[o + 2]; relitA[i * 4 + 3] = b[o + 3]; relitTop[i] = b[o + 4];
      }
      if(dsbGPU && dsbGPU.state!==opts.dsbWater){dsbGPU.dispose();dsbGPU=null;}
      if(opts.dsbWater && !dsbGPU)dsbGPU=BL.dsbWater.gpu(gl,opts.dsbWater);
      if(dsbGPU)dsbGPU.bind(programs.mesh);
      const fogColor = fog || NO_FOG, fogA = fog ? fogNear : FOG_OFF, fogB = fog ? fogFar : FOG_OFF + 1;
      fogVeil = fog && opts.fogVeil > 0 ? Math.min(1, opts.fogVeil) : 0;
      pictureFog = !!fog && opts.pictureFog === true; pictureFogColor = fogColor; pictureFogA = fogA; pictureFogB = fogB;
      if (fogVeil > 0) for (let i = 0; i < 3; i++) veiledClear[i] = clearOpt[i] + (fog[i] - clearOpt[i]) * fogVeil;
      const clear = fogVeil > 0 ? veiledClear : clearOpt;
      // `windTime` holds the sway where it stands (seconds; a scene's GAME MODE); otherwise the wind runs on the clock.
      if(projection)programs=projectedPrograms(programs,rigMode);
      const windTime = Number.isFinite(opts.windTime) ? opts.windTime : performance.now() * 0.001 % 3600;
      gl.useProgram(programs.plain.prog);
      gl.uniform1f(programs.plain.u.uWindTime, windTime);
      gl.useProgram(programs.mesh.prog);
      gl.uniform1f(programs.mesh.u.uWindTime, windTime);
      const f = res.fbo, sh = res.shadow, pg = programs;
      const skyAvailable = !!(horizon && zenith), skyOn = skyAvailable && !opts.viewRoots;
      const nLights = lights ? Math.min(lightCount, settings.lights) : 0;
      mat4.lookAt(view, camera.position, camera.target, camera.up || UP);
      BL.scene.cameraProjection(proj, camera, width / height);
      mat4.multiply(viewProj, proj, view);
      extractFrustum(viewProj);
      const llen = Math.hypot(light.x, light.y, light.z) || 1;
      const lx = light.x / llen, ly = light.y / llen, lz = light.z / llen;
      const slen = Math.hypot(sunDirection.x, sunDirection.y, sunDirection.z) || 1;
      const sx = sunDirection.x / slen, sy = sunDirection.y / slen, sz = sunDirection.z / slen;
      if (skyAvailable) {
        skyInverse(invViewProj, proj, view);
        gl.useProgram(pg.sky.prog);
        gl.uniform3fv(pg.sky.u.uHorizon, horizon);
        gl.uniform3fv(pg.sky.u.uZenith, zenith);
        gl.uniform3fv(pg.sky.u.uSun, sun);
        gl.uniform3f(pg.sky.u.uSunDir, sx, sy, sz);
        if (skyMoonDisc) gl.uniform3f(pg.sky.u.uMoonDir, moon.x, moon.y, moon.z);
        else gl.uniform3f(pg.sky.u.uMoonDir, 0, 0, 0);
        gl.uniform3f(pg.sky.u.uMoonSunDir, moonSun.x, moonSun.y, moonSun.z);
        gl.uniformMatrix3fv(pg.sky.u.uStarMatrix, false, starMatrix);
        gl.uniform1f(pg.sky.u.uStars, stars);
        // The sky's clouds, stars and sea move on the renderer's own clock, so every scene's water is alive.
        gl.uniform1f(pg.sky.u.uTime, performance.now() * 0.001 % 3600);
        gl.uniform1f(pg.sky.u.uClouds, clouds);
        gl.uniform4f(pg.sky.u.uSea, sea === null ? 0 : 1, sea === null ? 0 : sea, camera.position.y, 0);
        gl.uniform2f(pg.sky.u.uSeaEye, camera.position.x, camera.position.z);
        gl.uniform2f(pg.sky.u.uSeaFog, opts.seaFog && fog ? fogNear : FOG_OFF, opts.seaFog && fog ? fogFar : FOG_OFF + 1);
        gl.uniform3fv(pg.sky.u.uSeaFogColor, opts.seaFog && fog ? fog : NO_FOG);
        gl.uniform4f(pg.sky.u.uFogVeil, fogColor[0], fogColor[1], fogColor[2], fogVeil);
      }
      // Set the light back far enough to bracket the shadowed volume.
      const lightDist = shadowExtent * 1.8, lightDepth = shadowExtent * 1.5;
      // The shadow matrix takes the light direction on a grid of 1/size per axis so the static map can hold: a turn
      // of d radians moves a point at the shadow extent E by E*d in light space and a texel is 2E/size, so the grid's
      // worst turn (sqrt(3)/2 of a step) shifts it under half a texel whatever the extent. Shading keeps the exact light.
      let qx = Math.round(lx * sh.size) / sh.size, qy = Math.round(ly * sh.size) / sh.size, qz = Math.round(lz * sh.size) / sh.size;
      const qlen = Math.hypot(qx, qy, qz);
      qx /= qlen;
      qy /= qlen;
      qz /= qlen;
      LIGHT_EYE.x = shadowCenter.x + qx * lightDist;
      LIGHT_EYE.y = shadowCenter.y + qy * lightDist;
      LIGHT_EYE.z = shadowCenter.z + qz * lightDist;
      mat4.lookAt(lightView, LIGHT_EYE, shadowCenter, Math.abs(qy) > 0.96 ? NORTH_UP : UP);
      mat4.ortho(lightProj, -shadowExtent, shadowExtent, -shadowExtent, shadowExtent, Math.max(0.5, lightDist - lightDepth), lightDist + lightDepth);
      mat4.multiply(lightViewProj, lightProj, lightView);
      mat4.transformPoint4(P4, lightViewProj, 0, 0, 0);
      const shadowSnap = sh.size * 0.5;
      lightProj[12] += (Math.round(P4[0] * shadowSnap) - P4[0] * shadowSnap) / shadowSnap;
      lightProj[13] += (Math.round(P4[1] * shadowSnap) - P4[1] * shadowSnap) / shadowSnap;
      mat4.multiply(lightViewProj, lightProj, lightView);
      // Indexed loops: render stays on the baseline compiler, where for-of boxes an iterator result every record.
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i];
        rec.active = false;
        // Drop the references without trimming the backing store the next frame's collect would immediately regrow.
        // Slots past count already hold null: writes land under count and drawSlot swaps under drawCount.
        rec.nodes.fill(null, 0, rec.count);
        rec.batch = null;
        rec.offscreen = false;
      }
      activeCount = 0;
      reflectorNodes.length = 0;
      mirror.node = mirror.record = null;
      mirror.portal = mirror.frontFacing = mirror.walkThrough = false;
      mirror.reveal = 0;
      mirrorDebug.active = false;
      mirrorDebug.portal = false;
      mirrorDebug.reveal = 0;
      mirrorDebug.surfaceDrawn = false;
      mirrorDebug.ripples = 0;
      mirrorDebug.bodyContacts = mirrorDebug.bodyWaves = 0;
      mirror.shards = mirrorDebug.shardsDrawn = 0;
      culled = drawn = suppressed = smallCulled = rippleSurfaces = rippleWaves = 0;
      shadowFrame++;
      stableCasters=opts.stableShadowCasters===true;
      fogCull = opts.fogCull === true && fog && fogFar > fogNear && !projection ? fogFar : Infinity;
      fogEye[0] = camera.position.x; fogEye[1] = camera.position.y; fogEye[2] = camera.position.z;
      scopedView = !!opts.viewRoots;
      if (scopedView) {
        for (const node of opts.viewRoots) {
          updateWorld(node, node.parent?.world || null);
          traverseVisible(node, collectForRender);
        }
      } else { updateWorld(root, null); traverseVisible(root, collectForRender); }
      for (let i = 0; i < activeCount; i++) activeRecords[i].viewCount = activeRecords[i].count;
      // Decide the one capture before collecting observer graphs. Every other camera keeps its texture
      // without walking, transforming or uploading its source world this frame.
      const cameraFeeds = opts.cameraFeeds, stamp = performance.now();
      cameraFeedBlendClock = stamp;
      for (const t of reflectorTargets.values()) if (t.previousTex && stamp - t.previousAt >= 450) releaseFeedPrevious(t);
      let captureFeed = null;
      if (cameraFeeds?.length && !document.hidden) {
        const frameMs = stamp - cameraFeedFrameAt;
        const elapsedMs = cameraFeedFrameAt && frameMs > 0 && frameMs < 1000 ? Math.min(100, frameMs) : 0;
        cameraFeedFrameMs = cameraFeedFrameAt && frameMs < 1000 ? cameraFeedFrameMs * 0.9 + frameMs * 0.1 : 16.7;
        cameraFeedFrameAt = stamp;
        // Slow frames shed detail promptly. Upgrades need eight seconds of
        // headroom, with a cooldown after a downgrade so tiers cannot oscillate.
        const ceiling = qualityName === "low" ? 0 : qualityName === "medium" ? 1 : 2;
        cameraFeedLevel = Math.min(cameraFeedLevel, ceiling);
        cameraFeedBadMs = cameraFeedFrameMs > 24 ? cameraFeedBadMs + elapsedMs : 0;
        cameraFeedGoodMs = cameraFeedLevel < ceiling && cameraFeedFrameMs < 18.5 && stamp >= cameraFeedHoldUntil ? cameraFeedGoodMs + elapsedMs : 0;
        if (cameraFeedBadMs >= (cameraFeedFrameMs > 40 ? 200 : 500)) {
          cameraFeedLevel = Math.max(0, cameraFeedLevel - 1);
          cameraFeedBadMs = cameraFeedGoodMs = 0; cameraFeedHoldUntil = stamp + 6000;
        } else if (cameraFeedGoodMs >= 8000 && cameraFeedLevel < ceiling) {
          cameraFeedLevel++; cameraFeedGoodMs = 0;
        }
        // Bound total capture work as well as each feed. Slow main frames trade feed cadence for movement.
        const captureGap = cameraFeedFrameMs > 40 ? Math.min(500, Math.max(125, cameraFeedFrameMs * 2)) : cameraFeedFrameMs > 24 ? 66.7 : 33.3;
        cameraFeedCandidates.length = 0;
        for (let i = 0; i < cameraFeeds.length; i++) {
          const feed = cameraFeeds[i], surfaces = feed.surfaces;
          feed.visible = !!feed.forceCapture;
          feed.frameMs = cameraFeedFrameMs; feed.captureGap = captureGap;
          let size = 0, grid = 1;
          for (let k = 0; k < (surfaces ? surfaces.length : 1); k++) {
            const rec = records.get(surfaces ? surfaces[k] : feed.geometry);
            if (!rec?.active || rec.offscreen || !rec.drawCount) continue;
            feed.visible = true;
            const span = rec.geometry.cameraFeedGrid || 1;
            grid = Math.max(grid, span);
            for (let j = 0; j < rec.drawCount; j++) {
              const o = j * 4, s = rec.spheres;
              const distance = Math.hypot(s[o] - camera.position.x, s[o + 1] - camera.position.y, s[o + 2] - camera.position.z);
              size = Math.max(size, span * (s[o + 3] - CULL_MARGIN) / Math.max(0.1, distance));
            }
          }
          // Reserve at most half of the capture cadence for the selected picture:
          // about 15 Hz with headroom, slowing with the same global load budget.
          feed.refreshMs = feed.enhanced ? Math.max(66.7, captureGap * 2)
            : (feed.interval || (size > 0.28 ? 160 : size > 0.12 ? 350 : 700)) * (qualityName === "low" ? 1.5 : 1);
          feed.mosaicSize = grid; feed.screenSize = size; feed.detailTarget = 0;
          feed.adaptiveLevel = cameraFeedLevel;
          if ((!feed.roomBackground || feed.enhanced) && feed.visible && (feed.enhanced || feed.prewarm || size > 0.12)) cameraFeedCandidates.push(feed);
        }
        // Admit detail per feed: 3x3 pictures first, then 2x2s, then singles.
        // Within each group favor the largest projected picture. A furnished
        // feed costs one step; close-detail costs two, under the same cadence.
        cameraFeedCandidates.sort(cameraFeedRank);
        const focused = cameraFeedCandidates[0]?.enhanced ? cameraFeedCandidates[0] : null;
        const selected = cameraFeeds.find(feed => feed.enhanced && feed.source?.focus);
        // Looking away pauses work without rebuilding the same room on return.
        const focusedSource = selected && cameraFeedLevel > 0 ? selected.source : null;
        if (cameraFeedFocusedSource !== focusedSource) {
          cameraFeedFocusedSource?.focus.clear(); cameraFeedFocusedSource = focusedSource;
        }
        // A selected room spends the extra budget on its authored objects. Keep
        // the rest moving, but cap their detail and update them at most once a second.
        if (focused) for (const feed of cameraFeeds) if (!feed.enhanced && !feed.priority) feed.refreshMs = Math.max(1000, feed.refreshMs);
        let detailBudget = cameraFeedLevel === 2 ? (focused ? 12 : 24) : cameraFeedLevel === 1 ? (focused ? 5 : 8) : focused ? 1 : 0;
        for (let i = 0; i < cameraFeedCandidates.length && detailBudget; i++) {
          const feed = cameraFeedCandidates[i];
          if (feed.enhanced || feed.prewarm && cameraFeedLevel > 0 && cameraFeedFrameMs < 22 && detailBudget >= (cameraFeedLevel === 2 ? 8 : 4)) {
            // One selected grid can spend more of the same budget, with capture
            // size scaled to its span, while ordinary feeds relinquish detail.
            feed.detailTarget = cameraFeedLevel + 1;
            detailBudget = Math.max(0, detailBudget - (feed.detailTarget === 3 ? 8 : feed.detailTarget === 2 ? 4 : 1));
          } else {
            feed.detailTarget = Math.min(cameraFeedLevel, focused ? 1 : 2, feed.screenSize > 0.28 ? 2 : 1, detailBudget);
            detailBudget -= feed.detailTarget;
          }
        }
        cameraFeedCandidates.length = 0;
        for (let i = 0; i < cameraFeeds.length; i++) {
          const feed = cameraFeeds[i], wanted = feed.detailTarget;
          if (feed.detailWanted !== wanted) { feed.detailWanted = wanted; feed.detailSince = stamp; }
          if (feed.detail !== wanted && (feed.detail === undefined || wanted < feed.detail || feed.enhanced || feed.prewarm && wanted > cameraFeedLevel || stamp - feed.detailSince >= 2000)) {
            feed.detail = wanted; feed.heaviest = null;
          }
        }
        if (stamp - cameraFeedLast >= captureGap) {
          // Prewarm a new layout within the same capture budget. Alternate with the face camera so
          // low frame rates cannot starve either the pending area pictures or the live face.
          let warmFeed = null;
          for (let attempt = 0; attempt < cameraFeeds.length; attempt++) {
            const index = (cameraFeedTurn + attempt) % cameraFeeds.length, feed = cameraFeeds[index];
            if (feed.forceCapture && !feed.priority) { warmFeed = feed; cameraFeedTurn = (index + 1) % cameraFeeds.length; break; }
          }
          if (warmFeed && cameraFeedLastPriority) captureFeed = warmFeed;
          for (let i = 0; !captureFeed && i < cameraFeeds.length; i++) {
            const feed = cameraFeeds[i];
            if (feed.priority && feed.visible && stamp - feed.last >= feed.refreshMs) { captureFeed = feed; break; }
          }
          // Face captures retain precedence. The enhanced area picture takes
          // its next due slot before ordinary warmups and round-robin refreshes;
          // its two-slot interval leaves time for both of those to progress.
          for (let i = 0; !captureFeed && i < cameraFeeds.length; i++) {
            const feed = cameraFeeds[i];
            if (feed.enhanced && feed.visible && stamp - feed.last >= feed.refreshMs) { captureFeed = feed; break; }
          }
          if (!captureFeed) captureFeed = warmFeed;
          // Hover warming gets one early capture when it was admitted above the
          // ordinary detail ceiling; it does not acquire the 15 Hz focus cadence.
          for (let i = 0; !captureFeed && i < cameraFeeds.length; i++) {
            const feed = cameraFeeds[i];
            if (feed.prewarm && feed.visible && feed.detail > cameraFeedLevel && feed.captureWidth < cameraFeedWidth(feed)) { captureFeed = feed; break; }
          }
          for (let attempt = 0; !captureFeed && attempt < cameraFeeds.length; attempt++) {
            const index = (cameraFeedTurn + attempt) % cameraFeeds.length, feed = cameraFeeds[index];
            if (!feed.visible || stamp - feed.last < feed.refreshMs) continue;
            captureFeed = feed; cameraFeedTurn = (index + 1) % cameraFeeds.length;
          }
        }
        const source = captureFeed?.source;
        if (source) {
          source.focus?.restore();
          source.setDetail?.(captureFeed.detail || 0);
          source.update(source.captureAt === undefined ? 0.1 : Math.min(1, (stamp - source.captureAt) / 1000));
          source.focus?.apply(source === cameraFeedFocusedSource && !!captureFeed.enhanced, stamp, cameraFeedFrameMs < 24);
          source.captureAt = stamp;
          const first = activeCount;
          collectingCapture = true;
          try { updateWorld(source.root, null); traverseVisible(source.root, collectForRender); }
          finally { collectingCapture = false; }
          const captureRecords = source.captureRecords || (source.captureRecords = []);
          captureRecords.length = 0;
          for (let i = first; i < activeCount; i++) captureRecords.push(activeRecords[i]);
        } else if (scopedView && captureFeed && !captureFeed.roomBackground) {
          // Only the selected live island feed needs the outdoor graph, and only
          // on its scheduled capture frame. Room-only frames never walk it.
          collectingCapture = true;
          try { updateWorld(root, null); traverseVisible(root, collectForRender); }
          finally { collectingCapture = false; }
        }
      } else {
        cameraFeedFocusedSource?.focus.clear(); cameraFeedFocusedSource = null;
        cameraFeedFrameAt = 0; cameraFeedFrameMs = 16.7; cameraFeedLevel = 1; cameraFeedGoodMs = cameraFeedBadMs = 0;
      }
      activeRecords.length = activeCount;
      viewInstances = captureOnlyInstances = 0;
      clearPassRecords();
      for (let i = 0; i < activeRecords.length; i++) {
        const rec = activeRecords[i], g = rec.geometry;
        if (rec.line) lineRecords.push(rec);
        if (rec.count && g.glass) glassRecords.push(rec);
        if (rec.count && g.imageSurface?.blend) blendRecords.push(rec);
        const stage = g.matrixRevealBacking ? 1 : g.matrixGlyph ? 2 : g.glassOpacity ? 3 : 0;
        if (stage) stageRecords[stage].push(rec);
        viewInstances += rec.viewCount; captureOnlyInstances += rec.count - rec.viewCount;
        if (rec.offscreen) culled += rec.drawCount; else drawn += rec.drawCount;
        if (rec.geometry.mirrorSource && !rec.offscreen) mirror.shards += rec.drawCount;
        uploadForRender(rec);
        rec.livingClear = rec.living && livingClear(rec, matrix);
      }
      flushInstanceStream();
      // A matrix that moved since last frame (a following shadow centre) draws everything as before; a steady one
      // bakes the static casters once, then each frame copies them in and draws only the moving ones.
      let steady = true, baked = shadowStaticValid;
      for (let i = 0; i < 16; i++) {
        if (lightViewProj[i] !== shadowPrev[i]) steady = false;
        if (lightViewProj[i] !== shadowBaked[i]) baked = false;
      }
      shadowPrev.set(lightViewProj);
      infoPass = 0; shadowDraws = 0;
      // An opt-in scene can hold the completed depth texture between shadow samples. A different
      // light projection, scene or newly allocated shadow target always gets its own first draw.
      const shadowsOn = !scopedView || shadowStrength > 0 && directStrength > 0;
      const sample = opts.shadowSample;
      const reuseShadow = !scopedView && sample !== undefined && steady && sh.sample === sample &&
        sh.sampleRoot === root && sh.sampleRig === rigMode;
      if (shadowsOn && !reuseShadow) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sh.fb);
      gl.viewport(0, 0, sh.size, sh.size);
      gl.useProgram(pg.shadow.prog);
      gl.uniformMatrix4fv(pg.shadow.u.uLightViewProj, false, lightViewProj);
      extractFrustum(lightViewProj, LIGHT_FRUSTUM);
      markLightVisible();
      const rebake = markShadowStatic() || !baked;
      gl.cullFace(gl.FRONT);
      shadowDraws = 0;
      if (!steady) {
        shadowStaticValid = false;
        gl.clear(gl.DEPTH_BUFFER_BIT);
        drawParts("mesh", "shadow");
      } else {
        if (rebake) {
          gl.clear(gl.DEPTH_BUFFER_BIT);
          shadowSubset = 1;
          drawParts("mesh", "shadow");
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sh.staticFb);
          gl.blitFramebuffer(0, 0, sh.size, sh.size, 0, 0, sh.size, sh.size, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
          shadowBakedCount = 0;
          for (const rec of activeRecords) {
            if (rec.shadowStatic) {
              rec.shadowBake = shadowBake + 1;
              shadowBakedCount++;
            } else if (rec.shadowBake === shadowBake) rec.shadowSettle = Math.min(rec.shadowSettle * 2, SHADOW_SETTLE * 32);
          }
          shadowBake++;
          shadowBaked.set(lightViewProj);
          shadowStaticValid = true;
          shadowStaticRebuilds++;
        } else {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sh.staticFb);
          gl.blitFramebuffer(0, 0, sh.size, sh.size, 0, 0, sh.size, sh.size, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, sh.fb);
        shadowSubset = 2;
        drawParts("mesh", "shadow");
        shadowSubset = 0;
      }
      gl.cullFace(gl.BACK);
      shadowPassCount++;
      sh.sample = sample; sh.sampleRoot = sample === undefined ? null : root; sh.sampleRig = rigMode;
      } else if (!shadowsOn) { shadowStaticValid = false; sh.sampleRoot = null; }
      infoPass = 1;
      if (mirror.node) {
        updateMirrorSide(camera);
        if (mirror.portal) {
          skipMirrorPass("portal-open");
        } else if (prepareMirrorCamera(camera)) {
          // The last pane the camera drew lost every pixel to depth (rock, a cave wall): its capture is unseen, and the
          // pane keeps the one it has until a query finds it showing again.
          if (mirror.queryPending && gl.getQueryParameter(mirror.query, gl.QUERY_RESULT_AVAILABLE)) {
            mirror.occluded = !gl.getQueryParameter(mirror.query, gl.QUERY_RESULT);
            mirror.queryPending = false;
          }
          if (!ensureMirrorProgram()) skipMirrorPass("shader-pending");
          else if (mirror.occluded && mirror.captureValid) skipMirrorPass("occluded");
          // Skipped frames reuse the last reflection, including when the pane is only a few pixels across.
          else if (mirror.captureValid && mirror.frame++ % mirror.cadence) skipMirrorPass("cadence");
          else renderMirrorCapture(clear, sky, ground, direct, directStrength, ambientFloor, diffuseFloor, shadowStrength, shadowFloor, shadowBias, lx, ly, lz, sh, lights, nLights, skyOn, fogColor, fogA, fogB, matrix, spotLight, blacklight);
        }
        if (mirror.shards && environmentCaptureVisible() && ensureShardProgram()) {
          ensureEnvironment(clear);
          if (environment.valid !== 63 || environment.frame++ % settings.environmentCadence === 0) {
            const face = environment.next;
            prepareEnvironmentCamera(camera, face);
            renderMirrorCapture(clear, sky, ground, direct, directStrength, ambientFloor, diffuseFloor, shadowStrength, shadowFloor, shadowBias, lx, ly, lz, sh, lights, nLights, skyOn, fogColor, fogA, fogB, matrix, spotLight, blacklight, face);
            environment.next = (face + 1) % 6;
          }
        }
      }
      if (reflectorNodes.length && ensureMirrorProgram()) {
        // High preserves best plus one every frame. Medium follows its cadence for small panes; Low follows its
        // four-frame cadence even nearby. All tiers keep a visible pane's reflection at its capped texture size.
        const n = reflectorNodes.length;
        let best = -1, bestArea = 0, changed = -1, changedArea = 0;
        for (let i = 0; i < n; i++) {
          const node = reflectorNodes[i], t = reflectorTarget(node.geometry);
          t.area = reflectorArea(node, camera);
          if (t.area > bestArea) { bestArea = t.area; best = i; }
          if ((node.geometry.reflectEveryFrame || node.reflectionRevision !== undefined && node.reflectionRevision !== t.revision) && t.area > changedArea) {
            changed = i; changedArea = t.area;
          }
        }
        // A live looking glass or a short authored change (the Observatory's TV flashes) takes the existing first slot,
        // even between low-tier cadence frames. Offscreen mirrors still cost nothing.
        if (changed >= 0) { best = changed; bestArea = changedArea; }
        const due = qualityName === "high" || reflectorFrame++ % settings.mirrorCadence === 0;
        if (!due && changed < 0 && best >= 0 && reflectorTargets.get(reflectorNodes[best].geometry).valid
          && (qualityName === "low" || bestArea * 25 < width * height)) best = -1;
        // A glossy one, once it has a reflection, waits its tier's `GLOSS_CAPTURE.every` frames from its last capture
        // (`at`), nor takes the other pass's turn meanwhile (`resting`). A tier whose cadence is already that long refreshes
        // it on its cadence: the wait is counted in frames, not in the tier's due frames.
        glossClock++;
        let resting = -1;
        if (changed < 0 && best >= 0 && reflectorNodes[best].geometry.gloss && reflectorTargets.get(reflectorNodes[best].geometry).valid
          && glossClock - reflectorTargets.get(reflectorNodes[best].geometry).at < GLOSS_CAPTURE.every[qualityName]) { resting = best; best = -1; }
        // One just come into view with nothing captured yet goes first.
        let turn = -1;
        for (let i = 0; due && i < n && turn < 0; i++) {
          const t = reflectorTargets.get(reflectorNodes[i].geometry);
          if (i !== best && i !== resting && t.area > 0 && !t.valid) turn = i;
        }
        for (let k = 0; due && k < n && turn < 0; k++) {
          const i = (reflectorTurn + k) % n;
          if (i !== best && i !== resting && reflectorTargets.get(reflectorNodes[i].geometry).area > 0) turn = i;
        }
        if (turn >= 0) reflectorTurn = turn + 1;
        for (let pass = 0; pass < 2; pass++) {
          const i = pass ? turn : best;
          if (i < 0) continue;
          const node = reflectorNodes[i], t = reflectorTargets.get(node.geometry);
          if (!prepareMirrorCamera(camera, node, t)) continue;
          renderMirrorCapture(clear, sky, ground, direct, directStrength, ambientFloor, diffuseFloor, shadowStrength, shadowFloor, shadowBias, lx, ly, lz, sh, lights, nLights, skyOn, fogColor, fogA, fogB, matrix, spotLight, blacklight, -1, t);
          t.at = glossClock;
          t.revision = node.reflectionRevision;
        }
      }
      // One visible camera feed per frame, sharing the current world instances. No nested render, shadow
      // rebuild, CPU readback or recursive portal capture. Its geometry owns the target through releaseGeometry.
      if (captureFeed) {
        const feed = captureFeed;
        const seed = !!feed.backGeometry && feed.pending;
        const target = reflectorTarget(seed ? feed.backGeometry : feed.geometry), cam = feed.camera;
        target.blendResize = !feed.pending && !!(feed.enhanced || feed.prewarm);
        const contentRevision = feed.enhanced && feed.source === cameraFeedFocusedSource ? feed.source?.focus?.revision || 0 : 0;
        target.refreshContent = target.blendResize && target.feedRevision !== undefined && target.feedRevision !== contentRevision;
        target.feedRevision = contentRevision;
        // The one nested background image stays small even when the live face is enlarged.
        target.fixedWidth = seed ? (qualityName === "low" ? 192 : 256) : cameraFeedWidth(feed);
        target.fixedHeight = target.fixedWidth * 9 / 16;
        feed.captureWidth = target.fixedWidth; feed.captureHeight = target.fixedHeight;
        target.renderWidth = target.fixedWidth; target.renderHeight = target.fixedHeight;
        Object.assign(mirrorEye, cam.position);
        mat4.lookAt(mirrorView, cam.position, cam.target, cam.up || UP);
        BL.scene.cameraProjection(mirrorProj, cam, 16 / 9);
        mat4.multiply(mirrorViewProj, mirrorProj, mirrorView);
        skyInverse(mirrorInvViewProj, mirrorProj, mirrorView);
        const offset = infoPass * 3, calls = infoLive[offset], triangles = infoLive[offset + 1];
        // A previous main pass may still have this target bound as a screen sampler.
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, res.matrixTexture); gl.activeTexture(gl.TEXTURE0);
        cameraFeedCapture = true; cameraFeedRoom = !!feed.roomBackground && !!feed.backGeometry; cameraFeedSource = feed.source || null;
        cameraFeedDetail = feed.detail || 0;
        if (feed.profile && !feed.heaviest) captureProfile = new Map();
        try {
          const light = feed.light || feed.source?.light || opts.cameraFeedWorldLight;
          const outdoor = light === opts.cameraFeedWorldLight && !!light;
          renderMirrorCapture(light?.clear || clear, light?.sky || sky, light?.ground || ground, light?.direct || direct,
            light ? light.directStrength : directStrength, light ? light.ambientFloor : ambientFloor,
            light ? light.diffuseFloor : diffuseFloor, 0, 1, shadowBias, lx, ly, lz, sh, lights, 0,
            outdoor ? skyAvailable : !light && skyOn, light?.clear || fogColor, light ? FOG_OFF : fogA, light ? FOG_OFF + 1 : fogB, null, NO_SPOT_LIGHT, null, -1, target);
        } finally {
          cameraFeedCapture = cameraFeedRoom = false; cameraFeedSource = null;
          if (captureProfile) {
            feed.roomTriangles = 0;
            for (const [g, triangles] of captureProfile) if (g.architectRoom) feed.roomTriangles += triangles;
            feed.heaviest = Array.from(captureProfile, ([g, triangles]) => ({ mesh: g.cameraFeedLabel || (g.characterPart ? "character" : g.imageSurface?.atlas ? "foliage card" : "mesh"), vertices: (g.verts?.length || 0) / 3, triangles }))
              .sort((a, b) => b.triangles - a.triangles).slice(0, 5);
            captureProfile = captureGeometry = null;
          }
        }
        // Until the first live capture, display the clean seed. Keep it unchanged throughout this
        // broadcast: later passes write only the foreground target and sample only the seed behind it.
        if (feed.backGeometry) feed.seedOnly = seed;
        feed.draws = infoLive[offset] - calls; feed.triangles = infoLive[offset + 1] - triangles;
        feed.pending = feed.forceCapture = false; feed.last = stamp; feed.captures++; feed.geometry.imageSurface.version++;
        feed.focusPending = false;
        cameraFeedLast = stamp;
        cameraFeedLastPriority = !!feed.priority;
      }
      const viewActor = opts.beforeView?.();
      if (viewActor) {
        // Mirror and shadow buffers already hold the world pose. Refresh only
        // the changed actor instances for the player's camera pass.
        updateWorld(viewActor.root, viewActor.root.parent?.world || null);
        try {
          for (const node of viewActor.gunViewNodes) {
            if (!node.visible || !node.geometry) continue;
            const rec = records.get(node.geometry);
            if (!rec || !rec.active) continue;
            cullForRender(node, CULL, 0);
            if (hiddenFromCamera(node) || !slotInFrustum(CULL, 0, FRUSTUM)) continue;
            for (let i = rec.drawCount; i < rec.count; i++) {
              if (rec.nodes[i] !== node) continue;
              rec.spheres.set(CULL, i * 4);
              drawSlot(rec, i);
              break;
            }
          }
          for (let i = 0; i < activeRecords.length; i++) uploadForRender(activeRecords[i]);
          flushInstanceStream();
        } finally {
          opts.afterView?.();
          updateWorld(viewActor.root, viewActor.root.parent?.world || null);
        }
      }
      infoPass = 2;
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.scene);
      gl.viewport(0, 0, pw, ph);
      gl.clearColor(clear[0], clear[1], clear[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.clearBufferfv(gl.COLOR, 1, ZERO4);
      // With no Matrix wave running, meshes the mirror cave's standing Matrix cannot reach (no cave or glyph faces, no
      // cave of their own, no living instances) and with no special water shade through the plain variant: the mesh
      // shader with all of that compiled out. Both take the frame's settings, the full one last.
      const mainLights = lightsInView(lights, nLights, FRUSTUM);
      const plainFrame = !rigMode && !(matrix && matrix.active > 0);
      for (let k = plainFrame ? 0 : 1; k < 2; k++) {
        const mp = k ? pg.mesh : pg.plain;
        gl.useProgram(mp.prog);
        gl.uniformMatrix4fv(mp.u.uViewProj, false, viewProj);
        gl.uniformMatrix4fv(mp.u.uLightViewProj, false, lightViewProj);
        gl.uniform3f(mp.u.uEye, camera.position.x, camera.position.y, camera.position.z);
        applyViewDirection(mp, proj, view);
        gl.uniform3f(mp.u.uLightDir, lx, ly, lz);
        gl.uniform3fv(mp.u.uSky, sky);
        gl.uniform3fv(mp.u.uGround, ground);
        gl.uniform3fv(mp.u.uSun, direct);
        gl.uniform1f(mp.u.uDirectStrength, directStrength);
        gl.uniform1f(mp.u.uAmbientFloor, ambientFloor);
        gl.uniform1f(mp.u.uRelit, relitGain); gl.uniform1i(mp.u.uRelitCount, relitCount);
        if (relitCount) { gl.uniform4fv(mp.u.uRelitA, relitA); gl.uniform1fv(mp.u.uRelitTop, relitTop); }
        gl.uniform1f(mp.u.uDiffuseFloor, diffuseFloor);
        gl.uniform1f(mp.u.uShadowStrength, shadowStrength);
        gl.uniform1f(mp.u.uShadowFloor, shadowFloor);
        gl.uniform1f(mp.u.uShadowBias, shadowBias);
        gl.uniform1f(mp.u.uShadowTexel, 1 / sh.size);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sh.tex);
        gl.uniform1i(mp.u.uShadow, 0);
        bindProjection(mp);
        bindMatrixTexture(mp);
        if (mainLights) gl.uniform4fv(mp.u.uLights, viewLights, 0, mainLights * 8);
        gl.uniform1i(mp.u.uLightCount, mainLights);
        gl.uniform4fv(mp.u.uSpotLight, spotUniform(spotLight));
        gl.uniform3fv(mp.u.uFog, fogColor);
        gl.uniform2f(mp.u.uFogRange, fogA, fogB);
        gl.uniform4f(mp.u.uBlacklight, blacklight ? blacklight[0] : 0, blacklight ? blacklight[1] : 0, blacklight ? blacklight[2] : 0, blacklight ? blacklight[3] : 0);
        // With no matrix running these resolve to the same constants — its readers stay unreachable behind
        // uMatrixParams.x 0 and uMatrixPermanentCave 0 — so only the wave's arrivals move them again.
        if (matrix || !mp.matrixNone) {
          gl.uniform4f(mp.u.uMatrixParams, matrix ? matrix.active : 0, matrix ? matrix.radius : 0, matrix ? matrix.time : time, matrix ? matrix.density : 0);
          gl.uniform1i(mp.u.uMatrixSamples, Math.max(1, f.samples));
          if (matrix) gl.uniform3fv(mp.u.uMatrixOrigin, matrix.origin);
          else gl.uniform3f(mp.u.uMatrixOrigin, 0, 0, 0);
          gl.uniform4fv(mp.u.uMatrixCaves, matrix && matrix.caves || NO_MATRIX_CAVES);
          gl.uniform4fv(mp.u.uMatrixCaveBounds, matrix && matrix.caveBounds || NO_MATRIX_CAVES);
          gl.uniform1f(mp.u.uMatrixCaveNear, matrix && matrix.caveBounds ? matrix.caveNear : FOG_OFF);
          gl.uniform1f(mp.u.uMatrixPermanentCave, matrix ? matrix.permanentCave || 0 : 0);
          gl.uniform4fv(mp.u.uMatrixPermanentPlane, matrix && matrix.permanentPlane || NO_MATRIX_PLANE);
          gl.uniform4fv(mp.u.uMatrixPermanentAperture, matrix && matrix.permanentAperture || DEFAULT_MATRIX_APERTURE);
          gl.uniform1f(mp.u.uMatrixLivingGlobal, matrix ? matrix.livingGlobal ?? 1 : 1);
          mp.matrixNone = !matrix;
        }
      }
      // Depth first, then the opaque pass shades under EQUAL with depth writes off: the same vertex shader, invariant,
      // so the depths match, and with no write a shader that may discard keeps the early depth test (written, the
      // driver tests late and shades every hidden fragment). Each pixel is shaded once. Rigs keep their own programs.
      const prepass = depthPrepassEnabled(settings, tileBased, prepassOverride, rigMode);
      if (prepass) {
        const dp = pg.depth;
        gl.useProgram(dp.prog);
        gl.uniformMatrix4fv(dp.u.uViewProj, false, viewProj);
        gl.uniform3f(dp.u.uEye, camera.position.x, camera.position.y, camera.position.z);
        applyViewDirection(dp, proj, view);
        gl.uniform1f(dp.u.uWindTime, windTime);
        gl.colorMask(false, false, false, false);
        drawParts("mesh", "depth", true, true);
        gl.colorMask(true, true, true, true);
        gl.depthFunc(gl.EQUAL);
        gl.depthMask(false);
        gl.useProgram(pg.mesh.prog);
      }
      if (plainFrame) {
        gl.useProgram(pg.plain.prog);
        plainFilter = 1;
        drawParts("mesh", "plain", true, true);
        gl.useProgram(pg.mesh.prog);
        plainFilter = -1;
      }
      drawParts("mesh", "mesh", true, true);
      plainFilter = 0;
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      drawMirrorSurface(camera);
      drawReflectors(camera);
      if (skyOn) drawSky(invViewProj, camera.position.y);
      drawGlass(true, plainFrame);
      drawBlended(true);
      // Ordinary surfaces first, then the effect-only black liner and native voxel glyphs; alpha follows the backing
      // shader's wave, depth still rejects hidden faces.
      gl.useProgram(pg.mesh.prog);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawParts("mesh", "mesh", true, true, 1);
      drawParts("mesh", "mesh", true, true, 2);
      gl.depthMask(false);
      drawParts("mesh", "mesh", true, true, 3);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      drawRippleSurfaces();
      gl.useProgram(pg.line.prog);
      gl.uniformMatrix4fv(pg.line.u.uViewProj, false, viewProj);
      gl.uniform2f(pg.line.u.uViewport, pw, ph);
      gl.disable(gl.CULL_FACE);
      drawParts("line", "line", false, true);
      gl.enable(gl.CULL_FACE);
      infoPass = 3;
      if (f.samples > 0) blit(f);
      gl.disable(gl.DEPTH_TEST);
      const bw = f.bloomW, bh = f.bloomH;
      if (settings.bloom) {
        gl.useProgram(pg.blur.prog);
        gl.uniform1i(pg.blur.u.uTex, 0);
        gl.bindTexture(gl.TEXTURE_2D, f.bright);
        gl.uniform2f(pg.blur.u.uDir, 1.4 / bw, 0);
        fullscreen(pg.blur, f.ping[0].fb, bw, bh);
        gl.bindTexture(gl.TEXTURE_2D, f.ping[0].tex);
        gl.uniform2f(pg.blur.u.uDir, 0, 1.4 / bh);
        fullscreen(pg.blur, f.ping[1].fb, bw, bh);
        gl.bindTexture(gl.TEXTURE_2D, f.ping[1].tex);
        gl.uniform2f(pg.blur.u.uDir, 2.2 / bw, 0);
        fullscreen(pg.blur, f.ping[0].fb, bw, bh);
        gl.bindTexture(gl.TEXTURE_2D, f.ping[0].tex);
        gl.uniform2f(pg.blur.u.uDir, 0, 2.2 / bh);
        fullscreen(pg.blur, f.ping[1].fb, bw, bh);
        const ww = f.wideW, wh = f.wideH;
        gl.bindTexture(gl.TEXTURE_2D, f.ping[1].tex);
        gl.uniform2f(pg.blur.u.uDir, 1.6 / ww, 0);
        fullscreen(pg.blur, f.wide[0].fb, ww, wh);
        gl.bindTexture(gl.TEXTURE_2D, f.wide[0].tex);
        gl.uniform2f(pg.blur.u.uDir, 0, 1.6 / wh);
        fullscreen(pg.blur, f.wide[1].fb, ww, wh);
        gl.bindTexture(gl.TEXTURE_2D, f.wide[1].tex);
        gl.uniform2f(pg.blur.u.uDir, 2.8 / ww, 0);
        fullscreen(pg.blur, f.wide[0].fb, ww, wh);
        gl.bindTexture(gl.TEXTURE_2D, f.wide[0].tex);
        gl.uniform2f(pg.blur.u.uDir, 0, 2.8 / wh);
        fullscreen(pg.blur, f.wide[1].fb, ww, wh);
      }
      gl.useProgram(pg.composite.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, f.color);
      gl.uniform1i(pg.composite.u.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, settings.bloom ? f.ping[1].tex : f.bright);
      gl.uniform1i(pg.composite.u.uBloom, 1);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, f.wide ? f.wide[1].tex : f.bright);
      gl.uniform1i(pg.composite.u.uBloomWide, 2);
      // The sun's place on screen, when the sky is drawn, the sun is up and roughly ahead of the view.
      let shaft = 0;
      if (skyOn && f.depth && settings.shafts && sy > 0.02) {
        const far = camera.far * 0.9;
        mat4.transformPoint4(P4, viewProj, camera.position.x + sx * far, camera.position.y + sy * far, camera.position.z + sz * far);
        if (P4[3] > 0) {
          const ux = (P4[0] / P4[3]) * 0.5 + 0.5, uy = (P4[1] / P4[3]) * 0.5 + 0.5;
          const off = Math.max(0, Math.hypot(ux - 0.5, uy - 0.5) - 0.5);
          shaft = 0.55 * Math.min(1, sy * 6) * Math.max(0, 1 - off * 1.6);
          gl.uniform4f(pg.composite.u.uShaft, ux, uy, shaft, width / height);
          gl.uniform3fv(pg.composite.u.uShaftColor, sun);
        }
      }
      if (!shaft) gl.uniform4f(pg.composite.u.uShaft, 0, 0, 0, 1);
      // Only the shaft march reads the resolved depth, and it early-outs at zero strength.
      if (shaft && f.depthFb && f.samples > 0) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f.scene);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f.depthFb);
        gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      }
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, f.depth || f.bright);
      gl.uniform1i(pg.composite.u.uDepth, 4);
      gl.uniform1f(pg.composite.u.uBloomStrength, settings.bloom ? bloomStrength : 0);
      fullscreen(pg.composite, null, pw, ph);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DEPTH_TEST);
      glStats?.end();
      return true;
    };
    // Screen position of a world point, written into out.
    const project = (x, y, z, out = {}) => {
      mat4.transformPoint4(P4, viewProj, x, y, z);
      const depth = view[2] * x + view[6] * y + view[10] * z + view[14];
      if (P4[3] <= 0.01 || depth >= -0.01) return null;
      out.x = (P4[0] / P4[3] * 0.5 + 0.5) * width;
      out.y = (0.5 - P4[1] / P4[3] * 0.5) * height;
      out.depth = depth;
      return out;
    };
    const ray = (px, py, camera, out) => mat4.rayFromView(out, view, width, height, camera.fov, camera.position, px, py, camera.orthoMix, camera.orthoHeight);
    const setQuality = (name) => {
      if (!QUALITY[name] || QUALITY[name] === settings) return;
      settings = QUALITY[name];
      qualityName = name;
      // A downgrade releases the larger capture now, even when the mirror is offscreen until a later visit.
      if (mirror.width > settings.mirror) destroyMirrorTarget();
      buildShadow();
      resize();
    };
    // A scene may draw fewer pixels than its tier (Block Frenzy's Low detail): 1 is the tier's own density. The scene
    // that sets it puts it back to 1 when it leaves.
    const setScale = (s) => {
      if (s === scale) return;
      scale = s;
      resize();
    };
    const dispose = () => {
      if(dsbGPU){dsbGPU.dispose();dsbGPU=null;}
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      window.removeEventListener("resize", onResize);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", onResize);
      if(res.projectionSets){
        for(const set of res.projectionSets.values())for(const p of [set.mesh,set.plain]){
          for(const shader of p.shaders)gl.deleteShader(shader);
          gl.deleteProgram(p.prog);
        }
        res.projectionSets.clear();
      }
      if(res.projectionTexture){gl.deleteTexture(res.projectionTexture);res.projectionTexture=null;}
      destroyRecords();
      for (const geometry of [...reflectorTargets.keys()]) destroyReflector(geometry);
      destroyMirror();
      destroyFbo();
      destroyShadow();
      if (res.matrixTexture) gl.deleteTexture(res.matrixTexture);
      for (const p of Object.values(res.programs)) gl.deleteProgram(p.prog);
      if (rigPrograms) {
        for (const p of [rigPrograms.mesh, rigPrograms.shadow]) {
          // A canceled entry can leave these lazy variants linking. Release
          // their shaders even when context loss is unavailable.
          for (const shader of p.shaders) gl.deleteShader(shader);
          p.shaders.length = 0;
          gl.deleteProgram(p.prog);
        }
        rigPrograms = null; rigProgramsReady = false;
      }
      if (res.quadVao) gl.deleteVertexArray(res.quadVao);
      res.programs = {}; programs = res.programs; rigMode = false;
      const ext = gl.getExtension("WEBGL_lose_context");
      if (ext) ext.loseContext();
    };
    // Drop unreferenced buffers; they are rebuilt on demand.
    const releaseUnused = (live) => {
      BL.models.addLods(live);
      let released = 0;
      if(dsbGPU && !live.has(dsbGPU.state.geometry)){dsbGPU.dispose();dsbGPU=null;}
      if (mirror.geometry && !live.has(mirror.geometry)) destroyMirror();
      else if (!mirror.geometry && mirror.program) {
        let rippleLive = false;
        for (const geometry of live) if (geometry.mirrorRippleOnly || geometry.reflector) { rippleLive = true; break; }
        if (!rippleLive) destroyMirrorProgram();
      }
      for (const geometry of records.keys()) {
        if (live.has(geometry)) continue;
        const before = records.size;
        releaseGeometry(geometry);
        released += before - records.size;
      }
      return released;
    };
    const releaseGeometry = (geometry) => {
      if (geometry.foliageLods?.owner === geometry) { releaseGeometry(geometry.foliageLods.medium); releaseGeometry(geometry.foliageLods.far); }
      destroyReflector(geometry);
      if (geometry.meshRig) for (const program of [rigPrograms?.mesh, rigPrograms?.shadow]) {
        // Null forces the next ordinary draw to reset the joint-count uniform.
        if (program && program.rig === geometry.meshRig) program.rig = null;
      }
      const rec = records.get(geometry);
      if (!rec) return;
      deleteRecord(rec);
      records.delete(geometry);
      if (!records.size) destroyInstanceStream();
    };
    init();
    return {
      kind: "webgl2",
      tileBased,
      render,
      resize,
      project,
      ray,
      setQuality,
      setScale,
      releaseGeometry,
      prepareScene,
      // A retained old frame may still be displayed while pending, but a new tile waits for its selected channel.
      cameraFeedReady: feed => !lost && !feed.pending && !feed.focusPending && !!reflectorTargets.get(feed.seedOnly ? feed.backGeometry : feed.geometry)?.valid,
      cameraFeedBlend: feed => { const t = reflectorTargets.get(feed.geometry); return t?.previousTex ? Math.max(0, 1 - (cameraFeedBlendClock - t.previousAt) / 450) : 0; },
      // Owners of bounded, alternating meshes may prepare every variant before their first visible swap.
      prepareGeometry: (geometry) => { if (lost || !pollPrograms()) return false; recordFor(geometry); return true; },
      // A scene entering in slices (a released hub's return) builds here, a slice at a time, the meshes its first frame
      // would otherwise build all at once: every shown node's own mesh (with each of a foliage mesh's levels of detail,
      // since its frame picks one by distance) and, as the frame does, a rig's parts when rigs are drawn and its rig when not.
      prepareSteps: function* (root, rigs, slice) {
        const stack = [root];
        while (stack.length) {
          const node = stack.pop();
          if (!node.visible) continue;
          for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
          const g = node.geometry;
          if (!g || (rigs ? node.meshRigSource : g.meshRig)) continue;
          const lods = g.foliageLods && g.foliageLods.owner === g ? g.foliageLods : null;
          if (records.has(g) && (!lods || records.has(lods.medium) && records.has(lods.far))) continue;
          if (lost || !pollPrograms()) return;
          recordFor(g);
          if (lods) { recordFor(lods.medium); recordFor(lods.far); }
          // Half a construction slice: one large mesh can take as long again.
          if (performance.now() >= slice.until) { yield; slice.until = performance.now() + BL.buildTasks.SLICE_MS / 2; }
        }
      },
      createRig: createRendererRig,
      releaseUnused,
      // Read-only, on demand: inspecting resident identities never materializes a GPU record.
      geometryRecords: () => records.keys(),
      dispose,
      get quality() {
        return qualityName;
      },
      get stats() {
        let shadowFinite = true;
        for (let i = 0; i < 16; i++) if (!Number.isFinite(lightViewProj[i])) shadowFinite = false;
        return { instanceStreamCPUBytes: instanceStream.data ? instanceStream.data.byteLength : 0, instanceStreamGPUBytes: instanceStream.bytes, waterTextures: dsbGPU?2:0, records: records.size, active: activeRecords.length, viewInstances, captureOnlyInstances, mirrorResources: mirrorDebug.resources, imageTextures, rippleBodyTextures, shadowResources: res.shadow ? 4 : 0, shadowSize: res.shadow ? res.shadow.size : 0, shadowPassCount, shadowFinite, shadowDraws, shadowStatic: shadowStaticValid ? shadowBakedCount : 0, shadowStaticRebuilds, culled, drawn, suppressed, smallCulled, rippleSurfaces, rippleWaves, info };
      },
      get mirror() {
        return mirrorDebug;
      },
      get ready() {
        return !lost && !failure && ready && (!rigMode || rigProgramsReady);
      },
      get failure() {
        return failure;
      },
      get rigFailed() {
        return !!rigFailure;
      },
      get size() {
        return size;
      }
    };
  };
  BL.glRenderer = { createRenderer, createRig, isSupported, tileBasedGpu, QUALITY, POINT_LIGHT_CAPACITY, RELIT_MAX };
})();
