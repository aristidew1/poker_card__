// Sample the scene once per pixel so the foreground and walls can move at
// different speeds without a second copy of the rail or the dealer showing through.
const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
    uv = (position * vec2(1.0, -1.0) + 1.0) * 0.5;
  }
`;

const fragmentSource = `
  precision mediump float;
  varying vec2 uv;
  uniform sampler2D scene;
  uniform float depth;
  void main() {
    float sides = smoothstep(0.17, 0.45, abs(uv.x - 0.5));
    float walls = sides * (1.0 - smoothstep(0.44, 0.62, uv.y));
    float felt = smoothstep(0.67, 0.91, uv.y);
    vec2 distant = vec2(0.5 + (uv.x - 0.5) / (1.0 + 0.075 * depth),
      uv.y / (1.0 + 0.045 * depth));
    vec2 near = vec2(0.5 + (uv.x - 0.5) * (1.0 + 0.045 * depth),
      1.0 - (1.0 - uv.y) * (1.0 + 0.11 * depth));
    gl_FragColor = texture2D(scene, mix(mix(uv, distant, walls), near, felt));
  }
`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Shader compilation failed');
  return shader;
}

function openScene(canvas, image) {
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const gl = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, powerPreference: 'low-power',
  });
  if (!gl) return null;

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const positions = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

  const depthUniform = gl.getUniformLocation(program, 'depth');
  gl.viewport(0, 0, canvas.width, canvas.height);
  return (depth) => {
    gl.uniform1f(depthUniform, depth);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

export function createDepthRenderer(canvas, image) {
  let draw;
  let lastDepth;
  canvas.addEventListener('webglcontextlost', () => {
    draw = null;
    canvas.hidden = true;
  });

  return (depth) => {
    if (depth < .015 || draw === null || !image.complete || !image.naturalWidth) {
      canvas.hidden = true;
      lastDepth = undefined;
      return;
    }

    if (draw === undefined) {
      try {
        draw = openScene(canvas, image);
      } catch {
        draw = null;
      }
    }
    if (!draw || lastDepth === depth) return;
    lastDepth = depth;
    draw(depth);
    canvas.hidden = false;
  };
}
