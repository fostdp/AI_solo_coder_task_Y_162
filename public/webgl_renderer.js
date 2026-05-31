class WebGLRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    
    if (!this.gl) {
      throw new Error('WebGL not supported');
    }

    this.programs = {};
    this.buffers = {};
    this.particles = [];
    this.heatLines = [];
    this.camera = {
      rotationX: 0.5,
      rotationY: 0.3,
      zoom: 2.5,
      autoRotate: true
    };
    this.time = 0;
    this.running = false;

    this.init();
  }

  init() {
    const gl = this.gl;

    gl.clearColor(0.0, 0.04, 0.08, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);

    this.initShaders();
    this.initBuffers();
    this.initEventListeners();
  }

  initShaders() {
    const gl = this.gl;

    const particleVS = `
      attribute vec3 aPosition;
      attribute vec3 aNormal;
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aScale;
      
      uniform mat4 uModelMatrix;
      uniform mat4 uViewMatrix;
      uniform mat4 uProjectionMatrix;
      uniform float uTime;
      
      varying vec3 vNormal;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec3 vPosition;
      
      void main() {
        vec3 pos = aPosition * aScale;
        pos.y += sin(uTime * 2.0 + aPosition.x * 10.0) * 0.02;
        
        vec4 mvPosition = uViewMatrix * uModelMatrix * vec4(pos, 1.0);
        gl_Position = uProjectionMatrix * mvPosition;
        
        vNormal = mat3(uModelMatrix) * aNormal;
        vColor = aColor;
        vAlpha = aAlpha;
        vPosition = mvPosition.xyz;
      }
    `;

    const particleFS = `
      precision mediump float;
      
      varying vec3 vNormal;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec3 vPosition;
      
      uniform vec3 uLightDir;
      
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 lightDir = normalize(uLightDir);
        vec3 viewDir = normalize(-vPosition);
        
        float ambient = 0.3;
        float diffuse = max(dot(normal, lightDir), 0.0) * 0.6;
        
        vec3 halfDir = normalize(lightDir + viewDir);
        float specular = pow(max(dot(normal, halfDir), 0.0), 32.0) * 0.3;
        
        vec3 finalColor = vColor * (ambient + diffuse) + vec3(1.0) * specular;
        
        gl_FragColor = vec4(finalColor, vAlpha);
      }
    `;

    const heatLineVS = `
      attribute vec3 aPosition;
      attribute vec3 aColor;
      attribute float aIntensity;
      
      uniform mat4 uModelMatrix;
      uniform mat4 uViewMatrix;
      uniform mat4 uProjectionMatrix;
      uniform float uTime;
      
      varying vec3 vColor;
      varying float vIntensity;
      
      void main() {
        vec3 pos = aPosition;
        pos.y += sin(uTime * 3.0 + pos.x * 5.0 + pos.z * 3.0) * 0.05 * aIntensity;
        
        gl_Position = uProjectionMatrix * uViewMatrix * uModelMatrix * vec4(pos, 1.0);
        vColor = aColor;
        vIntensity = aIntensity;
      }
    `;

    const heatLineFS = `
      precision mediump float;
      
      varying vec3 vColor;
      varying float vIntensity;
      
      void main() {
        float alpha = 0.3 + vIntensity * 0.5;
        gl_FragColor = vec4(vColor * vIntensity, alpha);
      }
    `;

    this.programs.particle = this.createProgram(particleVS, particleFS);
    this.programs.heatLine = this.createProgram(heatLineVS, heatLineFS);
  }

  createProgram(vertexSource, fragmentSource) {
    const gl = this.gl;

    const vs = this.createShader(gl.VERTEX_SHADER, vertexSource);
    const fs = this.createShader(gl.FRAGMENT_SHADER, fragmentSource);

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(program));
    }

    return program;
  }

  createShader(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error('Shader compile error: ' + gl.getShaderInfoLog(shader));
    }

    return shader;
  }

  initBuffers() {
    const gl = this.gl;

    this.buffers.particle = {
      position: gl.createBuffer(),
      normal: gl.createBuffer(),
      index: gl.createBuffer()
    };

    this.buffers.heatLine = {
      position: gl.createBuffer(),
      color: gl.createBuffer(),
      intensity: gl.createBuffer()
    };

    this.generateSphereGeometry();
  }

  generateSphereGeometry() {
    const gl = this.gl;
    const latitudeBands = 16;
    const longitudeBands = 16;
    const radius = 0.5;

    const positions = [];
    const normals = [];
    const indices = [];

    for (let lat = 0; lat <= latitudeBands; lat++) {
      const theta = lat * Math.PI / latitudeBands;
      const sinTheta = Math.sin(theta);
      const cosTheta = Math.cos(theta);

      for (let lon = 0; lon <= longitudeBands; lon++) {
        const phi = lon * 2 * Math.PI / longitudeBands;
        const sinPhi = Math.sin(phi);
        const cosPhi = Math.cos(phi);

        const x = cosPhi * sinTheta;
        const y = cosTheta;
        const z = sinPhi * sinTheta;

        positions.push(radius * x, radius * y, radius * z);
        normals.push(x, y, z);
      }
    }

    for (let lat = 0; lat < latitudeBands; lat++) {
      for (let lon = 0; lon < longitudeBands; lon++) {
        const first = lat * (longitudeBands + 1) + lon;
        const second = first + longitudeBands + 1;

        indices.push(first, second, first + 1);
        indices.push(second, second + 1, first + 1);
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.particle.position);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.particle.normal);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.particle.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    this.buffers.particle.indexCount = indices.length;
  }

  generateParticleData(params) {
    const {
      count = 100,
      concentration = 0.05,
      shape = 'sphere',
      size = 0.5,
      color = [0.9, 0.3, 0.2],
      containerSize = 5
    } = params;

    this.particles = [];
    
    const minDist = size * 1.2;

    for (let i = 0; i < count; i++) {
      let attempts = 0;
      let validPosition = false;
      let x, y, z;

      while (!validPosition && attempts < 50) {
        x = (Math.random() - 0.5) * containerSize;
        y = (Math.random() - 0.5) * containerSize;
        z = (Math.random() - 0.5) * containerSize;

        validPosition = true;
        for (const p of this.particles) {
          const dx = x - p.x;
          const dy = y - p.y;
          const dz = z - p.z;
          if (Math.sqrt(dx * dx + dy * dy + dz * dz) < minDist) {
            validPosition = false;
            break;
          }
        }
        attempts++;
      }

      this.particles.push({
        x, y, z,
        vx: (Math.random() - 0.5) * 0.01,
        vy: (Math.random() - 0.5) * 0.01,
        vz: (Math.random() - 0.5) * 0.01,
        scale: size * (0.7 + Math.random() * 0.6),
        color: this.varyColor(color, 0.2),
        alpha: 0.85 + Math.random() * 0.15,
        rotationSpeed: (Math.random() - 0.5) * 0.02,
        rotation: Math.random() * Math.PI * 2,
        shape,
        baseY: y
      });
    }
  }

  varyColor(color, variation) {
    return [
      Math.min(1, Math.max(0, color[0] + (Math.random() - 0.5) * variation)),
      Math.min(1, Math.max(0, color[1] + (Math.random() - 0.5) * variation)),
      Math.min(1, Math.max(0, color[2] + (Math.random() - 0.5) * variation))
    ];
  }

  generateHeatLines(params) {
    const {
      count = 8,
      thermalGradient = 1.0,
      containerSize = 5
    } = params;

    this.heatLines = [];

    for (let i = 0; i < count; i++) {
      const startZ = -containerSize / 2 + (i + 0.5) * (containerSize / count);
      const points = [];
      const segments = 30;

      for (let j = 0; j <= segments; j++) {
        const t = j / segments;
        const x = (t - 0.5) * containerSize;
        const baseY = Math.sin(t * Math.PI * 2 + i) * 0.3;
        const y = baseY + (Math.random() - 0.5) * 0.2;
        const z = startZ + (Math.random() - 0.5) * 0.3;

        const intensity = Math.abs(Math.sin(t * Math.PI)) * thermalGradient;
        
        points.push({
          x, y, z,
          intensity,
          r: 1.0,
          g: 0.5 + intensity * 0.5,
          b: 0.0
        });
      }

      this.heatLines.push({ points });
    }
  }

  initEventListeners() {
    let isDragging = false;
    let lastX, lastY;

    this.canvas.addEventListener('mousedown', (e) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      this.camera.autoRotate = false;
    });

    this.canvas.addEventListener('mousemove', (e) => {
      if (!isDragging) return;

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;

      this.camera.rotationY += dx * 0.01;
      this.camera.rotationX += dy * 0.01;

      lastX = e.clientX;
      lastY = e.clientY;
    });

    this.canvas.addEventListener('mouseup', () => {
      isDragging = false;
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.camera.zoom += e.deltaY * 0.005;
      this.camera.zoom = Math.max(1.5, Math.min(5, this.camera.zoom));
    });

    this.canvas.addEventListener('dblclick', () => {
      this.camera.autoRotate = !this.camera.autoRotate;
    });
  }

  render() {
    const gl = this.gl;

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    if (this.camera.autoRotate) {
      this.camera.rotationY += 0.003;
    }

    const aspect = this.canvas.width / this.canvas.height;
    const projectionMatrix = this.perspectiveMatrix(45, aspect, 0.1, 100);
    const viewMatrix = this.lookAtMatrix(
      [0, 0, this.camera.zoom],
      [0, 0, 0],
      [0, 1, 0]
    );
    viewMatrix[0] = Math.cos(this.camera.rotationY);
    viewMatrix[1] = Math.sin(this.camera.rotationX) * Math.sin(this.camera.rotationY);
    viewMatrix[2] = -Math.cos(this.camera.rotationX) * Math.sin(this.camera.rotationY);
    viewMatrix[4] = 0;
    viewMatrix[5] = Math.cos(this.camera.rotationX);
    viewMatrix[6] = Math.sin(this.camera.rotationX);
    viewMatrix[8] = Math.sin(this.camera.rotationY);
    viewMatrix[9] = -Math.sin(this.camera.rotationX) * Math.cos(this.camera.rotationY);
    viewMatrix[10] = Math.cos(this.camera.rotationX) * Math.cos(this.camera.rotationY);

    this.renderHeatLines(projectionMatrix, viewMatrix);
    this.renderParticles(projectionMatrix, viewMatrix);

    this.time += 0.016;
    this.updateParticles();
  }

  renderParticles(projectionMatrix, viewMatrix) {
    const gl = this.gl;
    const program = this.programs.particle;

    gl.useProgram(program);

    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uProjectionMatrix'),
      false,
      projectionMatrix
    );
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uViewMatrix'),
      false,
      viewMatrix
    );
    gl.uniform3fv(
      gl.getUniformLocation(program, 'uLightDir'),
      [0.5, 0.8, 0.5]
    );
    gl.uniform1f(
      gl.getUniformLocation(program, 'uTime'),
      this.time
    );

    const positionLoc = gl.getAttribLocation(program, 'aPosition');
    const normalLoc = gl.getAttribLocation(program, 'aNormal');
    const colorLoc = gl.getAttribLocation(program, 'aColor');
    const alphaLoc = gl.getAttribLocation(program, 'aAlpha');
    const scaleLoc = gl.getAttribLocation(program, 'aScale');

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.particle.position);
    gl.enableVertexAttribArray(positionLoc);
    gl.vertexAttribPointer(positionLoc, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.particle.normal);
    gl.enableVertexAttribArray(normalLoc);
    gl.vertexAttribPointer(normalLoc, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.particle.index);

    for (const particle of this.particles) {
      const modelMatrix = this.translateMatrix(particle.x, particle.y, particle.z);

      gl.uniformMatrix4fv(
        gl.getUniformLocation(program, 'uModelMatrix'),
        false,
        modelMatrix
      );

      gl.disableVertexAttribArray(colorLoc);
      gl.vertexAttrib3fv(colorLoc, particle.color);

      gl.disableVertexAttribArray(alphaLoc);
      gl.vertexAttrib1f(alphaLoc, particle.alpha);

      gl.disableVertexAttribArray(scaleLoc);
      gl.vertexAttrib1f(scaleLoc, particle.scale);

      gl.drawElements(
        gl.TRIANGLES,
        this.buffers.particle.indexCount,
        gl.UNSIGNED_SHORT,
        0
      );
    }
  }

  renderHeatLines(projectionMatrix, viewMatrix) {
    const gl = this.gl;
    const program = this.programs.heatLine;

    gl.useProgram(program);

    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uProjectionMatrix'),
      false,
      projectionMatrix
    );
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uViewMatrix'),
      false,
      viewMatrix
    );
    gl.uniformMatrix4fv(
      gl.getUniformLocation(program, 'uModelMatrix'),
      false,
      this.identityMatrix()
    );
    gl.uniform1f(
      gl.getUniformLocation(program, 'uTime'),
      this.time
    );

    for (const line of this.heatLines) {
      const positions = [];
      const colors = [];
      const intensities = [];

      for (const point of line.points) {
        positions.push(point.x, point.y, point.z);
        colors.push(point.r, point.g, point.b);
        intensities.push(point.intensity);
      }

      const positionLoc = gl.getAttribLocation(program, 'aPosition');
      const colorLoc = gl.getAttribLocation(program, 'aColor');
      const intensityLoc = gl.getAttribLocation(program, 'aIntensity');

      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.heatLine.position);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(positionLoc);
      gl.vertexAttribPointer(positionLoc, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.heatLine.color);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(colors), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(colorLoc);
      gl.vertexAttribPointer(colorLoc, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.heatLine.intensity);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(intensities), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(intensityLoc);
      gl.vertexAttribPointer(intensityLoc, 1, gl.FLOAT, false, 0, 0);

      gl.lineWidth(2);
      gl.drawArrays(gl.LINE_STRIP, 0, line.points.length);
    }
  }

  updateParticles() {
    const boundary = 2.5;
    const damping = 0.98;
    const attraction = 0.001;

    for (const p of this.particles) {
      p.vy += Math.sin(this.time + p.x * 2) * 0.0005;

      p.vx *= damping;
      p.vy *= damping;
      p.vz *= damping;

      p.x += p.vx;
      p.y += p.vy;
      p.z += p.vz;

      if (p.x < -boundary) { p.x = -boundary; p.vx *= -0.8; }
      if (p.x > boundary) { p.x = boundary; p.vx *= -0.8; }
      if (p.y < -boundary) { p.y = -boundary; p.vy *= -0.8; }
      if (p.y > boundary) { p.y = boundary; p.vy *= -0.8; }
      if (p.z < -boundary) { p.z = -boundary; p.vz *= -0.8; }
      if (p.z > boundary) { p.z = boundary; p.vz *= -0.8; }

      p.rotation += p.rotationSpeed;
    }
  }

  perspectiveMatrix(fov, aspect, near, far) {
    const f = 1.0 / Math.tan(fov * Math.PI / 360);
    const nf = 1 / (near - far);

    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  lookAtMatrix(eye, center, up) {
    const z = this.normalize([
      eye[0] - center[0],
      eye[1] - center[1],
      eye[2] - center[2]
    ]);
    const x = this.normalize(this.cross(up, z));
    const y = this.cross(z, x);

    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -this.dot(x, eye), -this.dot(y, eye), -this.dot(z, eye), 1
    ]);
  }

  translateMatrix(x, y, z) {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      x, y, z, 1
    ]);
  }

  identityMatrix() {
    return new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  normalize(v) {
    const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
    return [v[0] / len, v[1] / len, v[2] / len];
  }

  cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  start() {
    this.running = true;
    this.animate();
  }

  stop() {
    this.running = false;
  }

  animate() {
    if (!this.running) return;
    this.render();
    requestAnimationFrame(() => this.animate());
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  setParticleColor(color) {
    for (const p of this.particles) {
      p.color = this.varyColor(color, 0.2);
    }
  }

  updateThermalIntensity(ratio) {
    const intensity = Math.min(1, ratio / 50);
    for (const line of this.heatLines) {
      for (const point of line.points) {
        point.r = 1.0;
        point.g = 0.3 + intensity * 0.7;
        point.b = 0.1 * (1 - intensity);
      }
    }
  }
}
