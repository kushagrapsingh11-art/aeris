(function () {
      const cloudsCanvas = document.getElementById('clouds-canvas');
      const grassCanvas = document.getElementById('grassland-canvas');
      const pollenCanvas = document.getElementById('pollen-canvas');
      const telemetryEl = document.getElementById('breeze-telemetry');
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Live Environment Settings (driven by Interactive Grass & Cloud Panel)
      const defaults = {
        windSpeed: 1.0,
        bladeHeight: 1.0,
        cursorBend: 1.0,
        cloudCover: 0.65,
        cloudDrift: 1.0,
        parallaxDepth: 1.0
      };
      const env = { ...defaults };

      // Panel DOM bindings
      const panelToggle = document.getElementById('env-toggle');
      const panelBody = document.getElementById('env-panel-body');
      const panelIcon = document.getElementById('env-toggle-icon');
      const resetBtn = document.getElementById('env-reset');

      const ctrlWind = document.getElementById('ctrl-wind');
      const ctrlHeight = document.getElementById('ctrl-height');
      const ctrlCursor = document.getElementById('ctrl-cursor');
      const ctrlClouds = document.getElementById('ctrl-clouds');
      const ctrlDrift = document.getElementById('ctrl-drift');
      const ctrlParallax = document.getElementById('ctrl-parallax');

      const valWind = document.getElementById('val-wind');
      const valHeight = document.getElementById('val-height');
      const valCursor = document.getElementById('val-cursor');
      const valClouds = document.getElementById('val-clouds');
      const valDrift = document.getElementById('val-drift');
      const valParallax = document.getElementById('val-parallax');

      function syncUI() {
        if (ctrlWind) ctrlWind.value = env.windSpeed;
        if (ctrlHeight) ctrlHeight.value = env.bladeHeight;
        if (ctrlCursor) ctrlCursor.value = env.cursorBend;
        if (ctrlClouds) ctrlClouds.value = env.cloudCover;
        if (ctrlDrift) ctrlDrift.value = env.cloudDrift;
        if (ctrlParallax) ctrlParallax.value = env.parallaxDepth;

        if (valWind) valWind.textContent = env.windSpeed.toFixed(1) + 'Ã—';
        if (valHeight) valHeight.textContent = env.bladeHeight.toFixed(2).replace(/0$/, '') + 'Ã—';
        if (valCursor) valCursor.textContent = env.cursorBend.toFixed(1) + 'Ã—';
        if (valClouds) valClouds.textContent = Math.round(env.cloudCover * 100) + '%';
        if (valDrift) valDrift.textContent = env.cloudDrift.toFixed(1) + 'Ã—';
        if (valParallax) valParallax.textContent = env.parallaxDepth.toFixed(1) + 'Ã—';
      }

      if (panelToggle && panelBody && panelIcon) {
        panelToggle.addEventListener('click', () => {
          const isOpen = panelToggle.getAttribute('aria-expanded') === 'true';
          panelToggle.setAttribute('aria-expanded', String(!isOpen));
          panelBody.hidden = isOpen;
          panelIcon.textContent = isOpen ? 'expand_more' : 'expand_less';
        });
      }

      if (ctrlWind) ctrlWind.addEventListener('input', (e) => { env.windSpeed = parseFloat(e.target.value); syncUI(); });
      if (ctrlHeight) ctrlHeight.addEventListener('input', (e) => { env.bladeHeight = parseFloat(e.target.value); syncUI(); });
      if (ctrlCursor) ctrlCursor.addEventListener('input', (e) => { env.cursorBend = parseFloat(e.target.value); syncUI(); });
      if (ctrlClouds) ctrlClouds.addEventListener('input', (e) => { env.cloudCover = parseFloat(e.target.value); syncUI(); });
      if (ctrlDrift) ctrlDrift.addEventListener('input', (e) => { env.cloudDrift = parseFloat(e.target.value); syncUI(); });
      if (ctrlParallax) ctrlParallax.addEventListener('input', (e) => { env.parallaxDepth = parseFloat(e.target.value); syncUI(); });
      if (resetBtn) resetBtn.addEventListener('click', () => { Object.assign(env, defaults); syncUI(); });
      syncUI();

      const cursor = {
        x: 0.5,
        y: 0.5,
        targetX: 0.5,
        targetY: 0.5,
        vx: 0,
        vy: 0,
        energy: 0
      };

      function updatePointer(clientX, clientY) {
        const rect = grassCanvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        cursor.targetX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        cursor.targetY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      }

      window.addEventListener('pointermove', (e) => updatePointer(e.clientX, e.clientY), { passive: true });
      window.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
      }, { passive: true });

      // -----------------------------------------------------------------------
      // 1. WebGL2 3D Parallax Volumetric Clouds
      // -----------------------------------------------------------------------
      function initParallaxClouds() {
        const gl = cloudsCanvas.getContext('webgl2', { alpha: true, antialias: true });
        if (!gl) return;

        const vs = `#version 300 es
        in vec2 a_pos;
        out vec2 v_uv;
        void main() {
          v_uv = a_pos * 0.5 + 0.5;
          gl_Position = vec4(a_pos, 0.0, 1.0);
        }`;

        const fs = `#version 300 es
        precision highp float;
        in vec2 v_uv;
        uniform float u_time;
        uniform vec2 u_resolution;
        uniform vec2 u_cursor;
        uniform float u_cloudCover;
        uniform float u_parallax;
        out vec4 outColor;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = rot * p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        vec4 cloudLayer(vec2 uv, float depth, float driftSpeed, float scale, float densityThresh) {
          vec2 parallax = (u_cursor - 0.5) * vec2(0.08, 0.035) * depth * u_parallax;
          vec2 p = (uv + parallax) * vec2(scale * 1.4, scale * 2.6);
          p.x += u_time * driftSpeed;

          float d = fbm(p);
          float dSun = fbm(p + vec2(0.18, 0.14));
          float thresh = mix(0.84, densityThresh - 0.12, u_cloudCover);
          float shape = smoothstep(thresh, thresh + 0.34, d);

          float lit = clamp((d - dSun) * 2.8 + 0.62, 0.0, 1.0);
          vec3 shadowCol = vec3(0.68, 0.78, 0.89);
          vec3 brightCol = vec3(1.0, 0.99, 0.97);
          vec3 col = mix(shadowCol, brightCol, lit);

          return vec4(col, shape * (0.45 + 0.45 * depth));
        }

        void main() {
          float aspect = u_resolution.x / max(1.0, u_resolution.y);
          vec2 uv = vec2(v_uv.x * aspect, v_uv.y);

          float skyMask = smoothstep(0.32, 0.62, v_uv.y);
          if (skyMask <= 0.001 || u_cloudCover <= 0.01) {
            outColor = vec4(0.0);
            return;
          }

          vec4 cFar  = cloudLayer(uv + vec2(0.4, 0.1), 0.35, 0.012, 1.8, 0.52);
          vec4 cMid  = cloudLayer(uv + vec2(2.1, -0.05), 0.75, 0.022, 1.35, 0.55);
          vec4 cNear = cloudLayer(uv + vec2(-1.3, 0.15), 1.30, 0.036, 0.95, 0.58);

          vec3 col = cFar.rgb * cFar.a;
          float a = cFar.a;

          col = mix(col, cMid.rgb, cMid.a);
          a = max(a, cMid.a);

          col = mix(col, cNear.rgb, cNear.a * 0.92);
          a = max(a, cNear.a * 0.92);

          outColor = vec4(col, a * skyMask * 0.92);
        }`;

        function compile(type, src) {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        }

        const vShader = compile(gl.VERTEX_SHADER, vs);
        const fShader = compile(gl.FRAGMENT_SHADER, fs);
        if (!vShader || !fShader) return;

        const prog = gl.createProgram();
        gl.attachShader(prog, vShader);
        gl.attachShader(prog, fShader);
        gl.linkProgram(prog);
        gl.useProgram(prog);

        const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
        const aPos = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        const uTime = gl.getUniformLocation(prog, 'u_time');
        const uRes = gl.getUniformLocation(prog, 'u_resolution');
        const uCursor = gl.getUniformLocation(prog, 'u_cursor');
        const uCloudCover = gl.getUniformLocation(prog, 'u_cloudCover');
        const uParallax = gl.getUniformLocation(prog, 'u_parallax');

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        function resizeClouds() {
          const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
          const w = Math.floor(cloudsCanvas.clientWidth * dpr);
          const h = Math.floor(cloudsCanvas.clientHeight * dpr);
          if (cloudsCanvas.width !== w || cloudsCanvas.height !== h) {
            cloudsCanvas.width = w;
            cloudsCanvas.height = h;
            gl.viewport(0, 0, w, h);
          }
        }

        let cloudTime = 0;
        let lastNow = performance.now();
        function frameClouds(now) {
          resizeClouds();
          const dt = Math.min(0.05, (now - lastNow) * 0.001);
          lastNow = now;
          if (!prefersReducedMotion) cloudTime += dt * env.cloudDrift;

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.uniform1f(uTime, prefersReducedMotion ? 1.0 : cloudTime);
          gl.uniform2f(uRes, cloudsCanvas.width, cloudsCanvas.height);
          gl.uniform2f(uCursor, cursor.x, cursor.y);
          gl.uniform1f(uCloudCover, env.cloudCover);
          gl.uniform1f(uParallax, env.parallaxDepth);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
          if (!prefersReducedMotion) requestAnimationFrame(frameClouds);
        }
        requestAnimationFrame(frameClouds);
      }

      // -----------------------------------------------------------------------
      // 2. WebGL2 3D Aeris One Purifier + Hyperrealistic Instanced Grass Field
      // -----------------------------------------------------------------------
      function initWebGL2Scene() {
        const gl = grassCanvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' });
        if (!gl) return;

        function compile(type, src) {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        }

        // --- A. 3D Aeris One Purifier Program ---
        const prodVS = `#version 300 es
        precision highp float;

        in vec3 a_pos;    // (thetaNorm, ly, rScale)
        in vec3 a_norm;   // (nx, ny, nz)

        uniform vec2 u_resolution;
        uniform vec2 u_cursor;
        uniform float u_prodX;
        uniform float u_prodZ;

        out vec3 v_norm;
        out float v_ly;
        out float v_theta;
        out vec3 v_local;

        void main() {
          float aspect = u_resolution.x / max(1.0, u_resolution.y);
          float theta = a_pos.x * 6.2831853;
          float ly = a_pos.y;
          float r = a_pos.z;

          // Subtle 3D cursor yaw/tilt
          float yaw = (u_cursor.x - 0.5) * 0.22;
          float cy = cos(yaw);
          float sy = sin(yaw);

          float lx = sin(theta) * r;
          float lz = cos(theta) * r;

          float rx = lx * cy + lz * sy;
          float rz = -lx * sy + lz * cy;

          vec3 n = vec3(
            a_norm.x * cy + a_norm.z * sy,
            a_norm.y,
            -a_norm.x * sy + a_norm.z * cy
          );

          float groundY = mix(-0.08, 0.36, pow(u_prodZ, 0.78));
          float prodHeight = 0.48;
          float prodRadius = 0.092;

          float sx = u_prodX + (rx * prodRadius) / aspect;
          float syPos = groundY + ly * prodHeight;
          float sz = u_prodZ - rz * 0.042;

          v_norm = normalize(n);
          v_ly = ly;
          v_theta = theta;
          v_local = vec3(rx, ly, rz);

          gl_Position = vec4(sx * 2.0 - 1.0, syPos * 2.0 - 1.0, sz, 1.0);
        }`;

        const prodFS = `#version 300 es
        precision highp float;

        in vec3 v_norm;
        in float v_ly;
        in float v_theta;
        in vec3 v_local;

        uniform float u_time;

        out vec4 outColor;

        void main() {
          vec3 N = normalize(v_norm);
          vec3 V = vec3(0.0, 0.1, 1.0);

          // Sunlit sky + meadow bounce lighting
          vec3 L_sun = normalize(vec3(0.65, 0.75, 0.65));
          vec3 L_sky = normalize(vec3(-0.7, 0.45, 0.5));
          vec3 L_grass = normalize(vec3(0.0, -1.0, 0.3));

          float diffSun = max(dot(N, L_sun), 0.0);
          float diffSky = max(dot(N, L_sky), 0.0);
          float diffGrass = max(dot(N, L_grass), 0.0);

          vec3 H = normalize(L_sun + V);
          float spec = pow(max(dot(N, H), 0.0), 42.0);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          // Base alabaster / stone-gray materials
          vec3 shellCol = vec3(0.915, 0.902, 0.875);
          vec3 baseCol  = vec3(0.765, 0.753, 0.725);
          vec3 capCol   = vec3(0.875, 0.863, 0.835);
          vec3 albedo = shellCol;

          if (v_ly < 0.062) {
            albedo = baseCol;
          } else if (v_ly > 0.935) {
            albedo = capCol;
          }

          // Subtle seam lines
          float baseSeam = smoothstep(0.006, 0.0, abs(v_ly - 0.062));
          float capSeam  = smoothstep(0.005, 0.0, abs(v_ly - 0.935));
          albedo *= (1.0 - (baseSeam + capSeam) * 0.35);

          // Recessed intake cavity + 20 horizontal metallic louver slats
          float inBand = smoothstep(0.24, 0.255, v_ly) * (1.0 - smoothstep(0.765, 0.78, v_ly));
          float frontWindow = smoothstep(-0.15, 0.25, v_local.z);
          float cavityMask = inBand * frontWindow;

          float slatPos = fract((v_ly - 0.25) / 0.52 * 20.0);
          float isSlat = smoothstep(0.18, 0.32, slatPos) * (1.0 - smoothstep(0.58, 0.72, slatPos));
          vec3 cavityDark = vec3(0.14, 0.155, 0.14);
          vec3 slatCol = vec3(0.42, 0.44, 0.415) * (0.7 + 0.5 * slatPos);

          // Gentle breathing sage airflow glow inside intake
          float pulse = 0.55 + 0.45 * sin(u_time * 1.6);
          vec3 sageGlow = vec3(0.58, 0.76, 0.65) * (0.14 + 0.10 * pulse) * (1.0 - abs(v_local.x) * 0.7);
          vec3 intakeCol = mix(cavityDark + sageGlow, slatCol, isSlat);

          albedo = mix(albedo, intakeCol, cavityMask * 0.96);

          // Front lower control ring + glowing sage LED dot
          vec2 ctrlDelta = vec2(v_local.x * 1.0, (v_ly - 0.135) * 3.1);
          float ctrlDist = length(ctrlDelta);
          float ctrlRing = smoothstep(0.012, 0.0, abs(ctrlDist - 0.115)) * step(0.0, v_local.z);
          float ledDot = smoothstep(0.026, 0.012, ctrlDist) * step(0.0, v_local.z);

          albedo = mix(albedo, vec3(0.62, 0.64, 0.60), ctrlRing * 0.8);

          // Combine lighting
          vec3 lit = albedo * (0.38 + diffSun * 0.68 * vec3(1.0, 0.97, 0.92) + diffSky * 0.24 * vec3(0.80, 0.90, 0.98));
          lit += albedo * diffGrass * 0.18 * vec3(0.32, 0.52, 0.24); // green grass bounce
          lit += vec3(1.0, 0.98, 0.94) * spec * mix(0.28, 0.06, cavityMask);
          lit += vec3(0.75, 0.86, 0.95) * fresnel * 0.18;

          // LED emissive
          lit = mix(lit, vec3(0.56, 0.80, 0.66) * (1.1 + 0.2 * pulse), ledDot);

          // Bottom ambient occlusion where grass hugs the plinth
          float rootAO = smoothstep(0.0, 0.14, v_ly);
          lit *= mix(0.52, 1.0, rootAO);

          outColor = vec4(lit, 1.0);
        }`;

        const pVS = compile(gl.VERTEX_SHADER, prodVS);
        const pFS = compile(gl.FRAGMENT_SHADER, prodFS);
        if (!pVS || !pFS) return;
        const prodProg = gl.createProgram();
        gl.attachShader(prodProg, pVS);
        gl.attachShader(prodProg, pFS);
        gl.linkProgram(prodProg);

        // Build lathe cylinder geometry for Aeris One
        const RADIAL = 64;
        const RINGS = 32;
        const pPositions = [];
        const pNormals = [];
        const pIndices = [];

        function profileRadius(t) {
          if (t < 0.055) return 1.06 - (t / 0.055) * 0.04;
          if (t > 0.94) return 0.82 - ((t - 0.94) / 0.06) * 0.22;
          const nt = (t - 0.055) / 0.885;
          const bulge = Math.sin(nt * Math.PI) * 0.09;
          return 1.0 - nt * 0.14 + bulge;
        }

        for (let y = 0; y <= RINGS; y++) {
          const ly = y / RINGS;
          const r = profileRadius(ly);
          const eps = 0.01;
          const dr = profileRadius(Math.min(1, ly + eps)) - profileRadius(Math.max(0, ly - eps));
          const ny = -dr * 0.8;
          for (let x = 0; x <= RADIAL; x++) {
            const thetaNorm = x / RADIAL;
            const theta = thetaNorm * Math.PI * 2;
            pPositions.push(thetaNorm, ly, r);
            pNormals.push(Math.sin(theta), ny, Math.cos(theta));
          }
        }
        for (let y = 0; y < RINGS; y++) {
          for (let x = 0; x < RADIAL; x++) {
            const i0 = y * (RADIAL + 1) + x;
            const i1 = i0 + 1;
            const i2 = i0 + (RADIAL + 1);
            const i3 = i2 + 1;
            pIndices.push(i0, i2, i1, i1, i2, i3);
          }
        }

        const prodVAO = gl.createVertexArray();
        gl.bindVertexArray(prodVAO);

        const prodPosBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, prodPosBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pPositions), gl.STATIC_DRAW);
        const pPosLoc = gl.getAttribLocation(prodProg, 'a_pos');
        gl.enableVertexAttribArray(pPosLoc);
        gl.vertexAttribPointer(pPosLoc, 3, gl.FLOAT, false, 0, 0);

        const prodNormBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, prodNormBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pNormals), gl.STATIC_DRAW);
        const pNormLoc = gl.getAttribLocation(prodProg, 'a_norm');
        gl.enableVertexAttribArray(pNormLoc);
        gl.vertexAttribPointer(pNormLoc, 3, gl.FLOAT, false, 0, 0);

        const prodIdxBuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, prodIdxBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(pIndices), gl.STATIC_DRAW);

        const puRes = gl.getUniformLocation(prodProg, 'u_resolution');
        const puCursor = gl.getUniformLocation(prodProg, 'u_cursor');
        const puProdX = gl.getUniformLocation(prodProg, 'u_prodX');
        const puProdZ = gl.getUniformLocation(prodProg, 'u_prodZ');
        const puTime = gl.getUniformLocation(prodProg, 'u_time');

        // --- B. Hyperrealistic Grass Field Program ---
        const vsSource = `#version 300 es
        precision highp float;

        in vec2 a_pos;
        in vec3 a_offset;
        in vec3 a_props;

        uniform float u_time;
        uniform vec2 u_resolution;
        uniform vec2 u_cursor;
        uniform vec2 u_cursorVel;
        uniform float u_cursorEnergy;
        uniform float u_bladeHeight;
        uniform float u_cursorStrength;
        uniform float u_prodX;
        uniform float u_prodZ;

        out float v_h;
        out float v_dry;
        out float v_depth;
        out float v_sunSpec;
        out float v_edge;
        out float v_ao;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          float h = a_pos.y;
          v_h = h;
          v_edge = abs(a_pos.x);
          v_dry = a_props.z;

          float wx = a_offset.x;
          float wz = a_offset.y;
          float scale = a_offset.z;

          float t = u_time;
          float gust1 = noise(vec2(wx * 2.1 - t * 0.55, wz * 3.2 - t * 0.35));
          float gust2 = noise(vec2(wx * 5.4 - t * 1.15, wz * 6.0 + t * 0.4));
          float micro = sin(t * 2.8 + a_props.x * 6.2831 + wx * 4.0) * 0.06;

          float windBend = (gust1 * 0.65 + gust2 * 0.35 - 0.32) * 0.72 + micro;

          float aspect = u_resolution.x / max(1.0, u_resolution.y);
          float persp = mix(1.0, 0.30, wz);
          float screenX = 0.5 + (wx * persp) / aspect;
          float groundY = mix(-0.08, 0.36, pow(wz, 0.78));
          float screenY = 1.0 - groundY;

          // Cursor interaction
          vec2 toBlade = vec2(screenX - u_cursor.x, screenY - u_cursor.y);
          toBlade.x *= aspect;
          float dist = length(toBlade);

          float radius = 0.24;
          float falloff = smoothstep(radius, 0.0, dist);
          float pushDir = sign(toBlade.x + 0.0001);
          float radialPush = falloff * pushDir * (0.45 + u_cursorEnergy * 0.85) * u_cursorStrength;
          float wakePush = falloff * u_cursorVel.x * 2.6 * u_cursorStrength;
          float pressDown = falloff * (0.28 + u_cursorEnergy * 0.35) * u_cursorStrength;

          // Product weight & radial bending underneath/around Aeris One
          float prodGroundY = mix(-0.08, 0.36, pow(u_prodZ, 0.78));
          vec2 toProd = vec2((screenX - u_prodX) * aspect, (groundY - prodGroundY) * 1.55);
          float prodDist = length(toProd);
          float prodFootR = 0.105;
          float prodHaloR = 0.195;
          float prodFalloff = smoothstep(prodHaloR, 0.02, prodDist);
          float prodPushDir = sign(toProd.x + 0.0001);
          float prodBend = prodFalloff * prodPushDir * 1.85;
          float prodPress = smoothstep(prodFootR * 1.45, 0.0, prodDist);

          v_ao = 1.0 - smoothstep(prodHaloR * 0.92, 0.015, prodDist) * 0.65;

          float totalBend = (windBend * (1.0 - prodPress * 0.75) + radialPush + wakePush + prodBend) * a_props.y;
          float bendCurve = pow(h, 1.65);

          float width = (1.0 - pow(h, 1.25)) * 0.0058 * scale * persp;
          float arch = sin(h * 1.4) * 0.015 * a_props.y;

          float combinedPress = clamp(pressDown * 0.35 + prodPress * 0.86, 0.0, 0.90);
          float bladeHeight = 0.27 * u_bladeHeight * scale * persp * (1.0 - combinedPress * bendCurve);
          float finalX = screenX + a_pos.x * width + (totalBend * 0.14 + arch) * bendCurve * persp;
          float finalY = groundY + h * bladeHeight;

          float sunAlign = clamp(0.5 + totalBend * 0.9, 0.0, 1.0);
          v_sunSpec = pow(sunAlign, 3.0) * pow(h, 1.4) * (1.0 - v_edge * 0.7);
          v_depth = wz;

          vec2 clip = vec2(finalX * 2.0 - 1.0, finalY * 2.0 - 1.0);
          gl_Position = vec4(clip, wz, 1.0);
        }`;

        const fsSource = `#version 300 es
        precision highp float;

        in float v_h;
        in float v_dry;
        in float v_depth;
        in float v_sunSpec;
        in float v_edge;
        in float v_ao;

        out vec4 outColor;

        void main() {
          float alpha = smoothstep(1.0, 0.92, v_h) * (1.0 - smoothstep(0.92, 1.0, v_depth));
          if (alpha < 0.08) discard;

          vec3 rootCol = vec3(0.035, 0.11, 0.06);
          vec3 midGreen = vec3(0.14, 0.35, 0.18);
          vec3 lushTip = vec3(0.45, 0.65, 0.28);
          vec3 dryTip = vec3(0.78, 0.68, 0.36);

          vec3 tipCol = mix(lushTip, dryTip, v_dry);
          vec3 baseCol = mix(rootCol, midGreen, smoothstep(0.0, 0.45, v_h));
          vec3 col = mix(baseCol, tipCol, smoothstep(0.35, 1.0, v_h));

          vec3 sss = vec3(0.88, 0.85, 0.45) * v_sunSpec * 0.55;
          col += sss;
          col *= mix(0.88, 1.04, 1.0 - v_edge * 0.5);
          col *= v_ao;

          vec3 horizonMist = vec3(0.86, 0.918, 0.949);
          float fog = smoothstep(0.45, 1.0, v_depth) * 0.84;
          col = mix(col, horizonMist, fog);

          outColor = vec4(col, alpha);
        }`;

        const vs = compile(gl.VERTEX_SHADER, vsSource);
        const fs = compile(gl.FRAGMENT_SHADER, fsSource);
        if (!vs || !fs) return;

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);

        const grassVAO = gl.createVertexArray();
        gl.bindVertexArray(grassVAO);

        const SEGMENTS = 5;
        const verts = [];
        for (let i = 0; i < SEGMENTS; i++) {
          const y0 = i / SEGMENTS;
          const y1 = (i + 1) / SEGMENTS;
          verts.push(-1, y0, 1, y0, -1, y1);
          verts.push(1, y0, 1, y1, -1, y1);
        }
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
        const aPosLoc = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(aPosLoc);
        gl.vertexAttribPointer(aPosLoc, 2, gl.FLOAT, false, 0, 0);

        const BLADE_COUNT = 28000;
        const offsets = new Float32Array(BLADE_COUNT * 3);
        const props = new Float32Array(BLADE_COUNT * 3);

        for (let i = 0; i < BLADE_COUNT; i++) {
          const z = Math.pow(Math.random(), 0.85);
          const spread = 1.35 + z * 2.4;
          offsets[i * 3 + 0] = (Math.random() - 0.5) * 2.0 * spread;
          offsets[i * 3 + 1] = z;
          offsets[i * 3 + 2] = 0.65 + Math.random() * 0.75 + (Math.random() > 0.92 ? 0.45 : 0.0);

          props[i * 3 + 0] = Math.random();
          props[i * 3 + 1] = 0.7 + Math.random() * 0.6;
          props[i * 3 + 2] = Math.random() > 0.76 ? 0.45 + Math.random() * 0.55 : Math.random() * 0.25;
        }

        const offsetBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, offsetBuf);
        gl.bufferData(gl.ARRAY_BUFFER, offsets, gl.STATIC_DRAW);
        const aOffsetLoc = gl.getAttribLocation(prog, 'a_offset');
        gl.enableVertexAttribArray(aOffsetLoc);
        gl.vertexAttribPointer(aOffsetLoc, 3, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(aOffsetLoc, 1);

        const propsBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, propsBuf);
        gl.bufferData(gl.ARRAY_BUFFER, props, gl.STATIC_DRAW);
        const aPropsLoc = gl.getAttribLocation(prog, 'a_props');
        gl.enableVertexAttribArray(aPropsLoc);
        gl.vertexAttribPointer(aPropsLoc, 3, gl.FLOAT, false, 0, 0);
        gl.vertexAttribDivisor(aPropsLoc, 1);

        const uTime = gl.getUniformLocation(prog, 'u_time');
        const uRes = gl.getUniformLocation(prog, 'u_resolution');
        const uCursor = gl.getUniformLocation(prog, 'u_cursor');
        const uCursorVel = gl.getUniformLocation(prog, 'u_cursorVel');
        const uCursorEnergy = gl.getUniformLocation(prog, 'u_cursorEnergy');
        const uBladeHeight = gl.getUniformLocation(prog, 'u_bladeHeight');
        const uCursorStrength = gl.getUniformLocation(prog, 'u_cursorStrength');
        const uProdX = gl.getUniformLocation(prog, 'u_prodX');
        const uProdZ = gl.getUniformLocation(prog, 'u_prodZ');

        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        function resize() {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = Math.floor(grassCanvas.clientWidth * dpr);
          const h = Math.floor(grassCanvas.clientHeight * dpr);
          if (grassCanvas.width !== w || grassCanvas.height !== h) {
            grassCanvas.width = w;
            grassCanvas.height = h;
            gl.viewport(0, 0, w, h);
          }
        }

        let windTime = 0;
        let lastNow = performance.now();
        function frame(now) {
          resize();
          const dt = Math.min(0.05, (now - lastNow) * 0.001);
          lastNow = now;
          if (!prefersReducedMotion) windTime += dt * env.windSpeed;
          const t = prefersReducedMotion ? 0.5 : windTime;

          const dx = cursor.targetX - cursor.x;
          const dy = cursor.targetY - cursor.y;
          cursor.vx = cursor.vx * 0.82 + dx * 0.25;
          cursor.vy = cursor.vy * 0.82 + dy * 0.25;
          cursor.x += cursor.vx;
          cursor.y += cursor.vy;
          const speed = Math.hypot(cursor.vx, cursor.vy);
          cursor.energy = Math.min(1.0, cursor.energy * 0.92 + speed * 8.0);

          if (telemetryEl && !prefersReducedMotion) {
            const ms = (1.1 * env.windSpeed + cursor.energy * 3.4).toFixed(1);
            telemetryEl.textContent = `AIRFLOW Â· ${ms} M/S Â· 18 dB`;
          }

          const aspect = grassCanvas.width / Math.max(1, grassCanvas.height);
          const prodX = aspect >= 1.0 ? 0.61 : 0.72;
          const prodZ = 0.27;

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

          // 1. Draw 3D Aeris One Purifier seated in meadow
          gl.useProgram(prodProg);
          gl.bindVertexArray(prodVAO);
          gl.uniform2f(puRes, grassCanvas.width, grassCanvas.height);
          gl.uniform2f(puCursor, cursor.x, cursor.y);
          gl.uniform1f(puProdX, prodX);
          gl.uniform1f(puProdZ, prodZ);
          gl.uniform1f(puTime, now * 0.001);
          gl.drawElements(gl.TRIANGLES, pIndices.length, gl.UNSIGNED_SHORT, 0);

          // 2. Draw 28,000 depth-tested grass blades around & over purifier base
          gl.useProgram(prog);
          gl.bindVertexArray(grassVAO);
          gl.uniform1f(uTime, t);
          gl.uniform2f(uRes, grassCanvas.width, grassCanvas.height);
          gl.uniform2f(uCursor, cursor.x, cursor.y);
          gl.uniform2f(uCursorVel, cursor.vx, cursor.vy);
          gl.uniform1f(uCursorEnergy, cursor.energy);
          gl.uniform1f(uBladeHeight, env.bladeHeight);
          gl.uniform1f(uCursorStrength, env.cursorBend);
          gl.uniform1f(uProdX, prodX);
          gl.uniform1f(uProdZ, prodZ);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, SEGMENTS * 6, BLADE_COUNT);

          if (!prefersReducedMotion) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }

      // -----------------------------------------------------------------------
      // 3. Drifting Sunlit Pollen Motes (Canvas2D Overlay)
      // -----------------------------------------------------------------------
      function initPollen() {
        const ctx = pollenCanvas.getContext('2d');
        if (!ctx) return;

        const motes = Array.from({ length: 42 }, () => ({
          x: Math.random(),
          y: 0.35 + Math.random() * 0.65,
          r: 0.8 + Math.random() * 1.8,
          vx: 0.0002 + Math.random() * 0.0005,
          vy: -0.00015 + Math.random() * 0.0003,
          alpha: 0.2 + Math.random() * 0.45
        }));

        function resizePollen() {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          pollenCanvas.width = Math.floor(pollenCanvas.clientWidth * dpr);
          pollenCanvas.height = Math.floor(pollenCanvas.clientHeight * dpr);
        }

        function drawPollen() {
          resizePollen();
          const w = pollenCanvas.width;
          const h = pollenCanvas.height;
          ctx.clearRect(0, 0, w, h);

          for (const m of motes) {
            if (!prefersReducedMotion) {
              m.x += m.vx * env.windSpeed + cursor.vx * 0.35;
              m.y += m.vy + cursor.vy * 0.2;
              if (m.x > 1.05) m.x = -0.05;
              if (m.x < -0.05) m.x = 1.05;
              if (m.y > 1.05) m.y = 0.35;
              if (m.y < 0.3) m.y = 1.0;
            }
            ctx.beginPath();
            ctx.arc(m.x * w, m.y * h, m.r, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 248, 224, ${m.alpha})`;
            ctx.fill();
          }

          if (!prefersReducedMotion) requestAnimationFrame(drawPollen);
        }
        requestAnimationFrame(drawPollen);
      }

      // -----------------------------------------------------------------------
      // 4. Interactive 3D Product Close-Up View
      // -----------------------------------------------------------------------
      function initCloseupView() {
        const modal = document.getElementById('closeup-modal');
        const openBtn = document.getElementById('open-closeup-btn');
        const closeBtn = document.getElementById('close-closeup-btn');
        const closeupCanvas = document.getElementById('closeup-canvas');
        const zoomInBtn = document.getElementById('closeup-zoom-in');
        const zoomOutBtn = document.getElementById('closeup-zoom-out');
        const zoomResetBtn = document.getElementById('closeup-zoom-reset');
        const partBtns = document.querySelectorAll('.closeup-part-btn');
        const modeBtns = document.querySelectorAll('.closeup-mode-btn');
        const partNameEl = document.getElementById('closeup-part-name');
        const partSpecEl = document.getElementById('closeup-part-spec');
        const partDescEl = document.getElementById('closeup-part-desc');
        const modeReadoutEl = document.getElementById('closeup-mode-readout');

        if (!modal || !closeupCanvas) return;

        const parts = {
          louvers: {
            name: 'Anodized 20-Slat Intake',
            spec: 'HEPA H13',
            desc: 'Twenty precision-spaced horizontal louvers draw room air 360Â° into a medical-grade HEPA H13 & activated carbon core, capturing 99.97% of airborne particles down to 0.3 microns.',
            yaw: 0.25,
            pitch: 0.08,
            zoom: 1.15,
            focusY: 0.0,
            bandMin: 0.24,
            bandMax: 0.78
          },
          diffuser: {
            name: 'Laminar Top Diffuser',
            spec: '18 dB QUIET',
            desc: 'A softly chamfered acoustic cap channels purified air upward in a gentle laminar column, circulating 60 mÂ² rooms without drafts or turbulence.',
            yaw: -0.35,
            pitch: 0.42,
            zoom: 1.25,
            focusY: -0.18,
            bandMin: 0.90,
            bandMax: 1.0
          },
          sensor: {
            name: 'Optical PM2.5 Ring & Dial',
            spec: 'LASER 0.1 Î¼m',
            desc: 'A flush-mounted tactile ring and sage-green optical indicator continuously sample particulate density every second, adjusting fan speed automatically.',
            yaw: 0.0,
            pitch: -0.05,
            zoom: 1.35,
            focusY: 0.22,
            bandMin: 0.08,
            bandMax: 0.22
          },
          plinth: {
            name: 'Weighted Stone Plinth',
            spec: 'ANTI-VIBRATION',
            desc: 'Machined mineral-composite base isolates motor resonance at the floor line, keeping operation quieter than a library whisper.',
            yaw: 0.45,
            pitch: -0.16,
            zoom: 1.30,
            focusY: 0.28,
            bandMin: 0.0,
            bandMax: 0.075
          }
        };

        const modes = {
          auto: { readout: '1.2 M/S Â· 18 dB', pulseSpeed: 1.6, glowBoost: 1.0 },
          whisper: { readout: '0.7 M/S Â· 14 dB', pulseSpeed: 0.85, glowBoost: 0.65 },
          boost: { readout: '3.4 M/S Â· 32 dB', pulseSpeed: 3.6, glowBoost: 1.85 }
        };

        const state = {
          open: false,
          yaw: 0.25,
          targetYaw: 0.25,
          pitch: 0.08,
          targetPitch: 0.08,
          zoom: 1.0,
          targetZoom: 1.0,
          focusY: 0.0,
          targetFocusY: 0.0,
          bandMin: 0.24,
          bandMax: 0.78,
          pulseSpeed: 1.6,
          glowBoost: 1.0,
          dragging: false,
          lastX: 0,
          lastY: 0
        };

        function updateZoomLabel() {
          if (zoomResetBtn) zoomResetBtn.textContent = state.targetZoom.toFixed(1) + 'Ã—';
        }

        function setPart(key) {
          const p = parts[key];
          if (!p) return;
          state.targetYaw = p.yaw;
          state.targetPitch = p.pitch;
          state.targetZoom = p.zoom;
          state.targetFocusY = p.focusY;
          state.bandMin = p.bandMin;
          state.bandMax = p.bandMax;
          updateZoomLabel();

          if (partNameEl) partNameEl.textContent = p.name;
          if (partSpecEl) partSpecEl.textContent = p.spec;
          if (partDescEl) partDescEl.textContent = p.desc;

          partBtns.forEach((btn) => {
            const active = btn.dataset.part === key;
            btn.setAttribute('aria-selected', String(active));
            btn.className = active
              ? 'closeup-part-btn text-left rounded-xl border border-light-primary bg-light-primary/10 px-gutter-md py-gutter-sm transition-colors'
              : 'closeup-part-btn text-left rounded-xl border border-light-outline-variant bg-light-surface px-gutter-md py-gutter-sm hover:border-light-outline transition-colors';
            const eyebrow = btn.querySelector('span:first-child');
            if (eyebrow) {
              eyebrow.className = active
                ? 'block font-label text-label-sm uppercase tracking-wider text-light-primary'
                : 'block font-label text-label-sm uppercase tracking-wider text-light-on-surface-variant';
            }
          });
        }

        function setMode(key) {
          const m = modes[key];
          if (!m) return;
          state.pulseSpeed = m.pulseSpeed;
          state.glowBoost = m.glowBoost;
          if (modeReadoutEl) modeReadoutEl.textContent = m.readout;

          modeBtns.forEach((btn) => {
            const active = btn.dataset.mode === key;
            btn.className = active
              ? 'closeup-mode-btn rounded-full border border-light-primary bg-light-primary text-light-on-primary py-gutter-xs px-gutter-sm text-label-sm font-label uppercase tracking-wider transition-colors'
              : 'closeup-mode-btn rounded-full border border-light-outline-variant bg-light-surface text-light-on-surface py-gutter-xs px-gutter-sm text-label-sm font-label uppercase tracking-wider hover:border-light-outline transition-colors';
          });
        }

        function openModal() {
          state.open = true;
          modal.hidden = false;
          document.body.style.overflow = 'hidden';
          requestAnimationFrame(renderCloseup);
        }

        function closeModal() {
          state.open = false;
          modal.hidden = true;
          document.body.style.overflow = '';
        }

        if (openBtn) openBtn.addEventListener('click', openModal);
        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => {
          if (e.target === modal) closeModal();
        });
        window.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && state.open) closeModal();
        });

        // Clicking directly on the 3D purifier in the meadow opens Close-Up View
        function isOverMeadowProduct(clientX, clientY) {
          const rect = grassCanvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return false;
          const nx = (clientX - rect.left) / rect.width;
          const ny = 1.0 - (clientY - rect.top) / rect.height;
          const aspect = rect.width / Math.max(1, rect.height);
          const prodX = aspect >= 1.0 ? 0.61 : 0.72;
          const prodZ = 0.27;
          const groundY = -0.08 + 0.44 * Math.pow(prodZ, 0.78);
          return Math.abs(nx - prodX) < (0.095 / aspect) && ny >= groundY && ny <= groundY + 0.48;
        }

        grassCanvas.addEventListener('pointermove', (e) => {
          grassCanvas.style.cursor = isOverMeadowProduct(e.clientX, e.clientY) ? 'pointer' : 'crosshair';
        }, { passive: true });

        grassCanvas.addEventListener('click', (e) => {
          if (isOverMeadowProduct(e.clientX, e.clientY)) openModal();
        });

        partBtns.forEach((btn) => btn.addEventListener('click', () => setPart(btn.dataset.part)));
        modeBtns.forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

        if (zoomInBtn) zoomInBtn.addEventListener('click', () => {
          state.targetZoom = Math.min(1.8, state.targetZoom + 0.2);
          updateZoomLabel();
        });
        if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => {
          state.targetZoom = Math.max(0.75, state.targetZoom - 0.2);
          updateZoomLabel();
        });
        if (zoomResetBtn) zoomResetBtn.addEventListener('click', () => {
          state.targetYaw = 0.25;
          state.targetPitch = 0.08;
          state.targetZoom = 1.0;
          state.targetFocusY = 0.0;
          updateZoomLabel();
        });

        closeupCanvas.addEventListener('pointerdown', (e) => {
          state.dragging = true;
          state.lastX = e.clientX;
          state.lastY = e.clientY;
          closeupCanvas.setPointerCapture(e.pointerId);
        });
        closeupCanvas.addEventListener('pointermove', (e) => {
          if (!state.dragging) return;
          const dx = e.clientX - state.lastX;
          const dy = e.clientY - state.lastY;
          state.lastX = e.clientX;
          state.lastY = e.clientY;
          state.targetYaw += dx * 0.012;
          state.targetPitch = Math.max(-0.45, Math.min(0.65, state.targetPitch + dy * 0.008));
        });
        closeupCanvas.addEventListener('pointerup', () => { state.dragging = false; });
        closeupCanvas.addEventListener('pointercancel', () => { state.dragging = false; });
        closeupCanvas.addEventListener('wheel', (e) => {
          e.preventDefault();
          state.targetZoom = Math.max(0.75, Math.min(1.8, state.targetZoom - e.deltaY * 0.001));
          updateZoomLabel();
        }, { passive: false });

        // WebGL2 Renderer for Close-Up Stage
        const gl = closeupCanvas.getContext('webgl2', { alpha: true, antialias: true });
        if (!gl) return;

        function compile(type, src) {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
        }

        const vs = `#version 300 es
        precision highp float;
        in vec3 a_pos;
        in vec3 a_norm;

        uniform vec2 u_resolution;
        uniform float u_yaw;
        uniform float u_pitch;
        uniform float u_zoom;
        uniform float u_focusY;

        out vec3 v_norm;
        out float v_ly;
        out vec3 v_local;

        void main() {
          float aspect = u_resolution.x / max(1.0, u_resolution.y);
          float theta = a_pos.x * 6.2831853;
          float ly = a_pos.y;
          float r = a_pos.z;

          float lx = sin(theta) * r * 0.30;
          float lyCentered = (ly - 0.5) * 0.88;
          float lz = cos(theta) * r * 0.30;

          float cy = cos(u_yaw), sy = sin(u_yaw);
          float cp = cos(u_pitch), sp = sin(u_pitch);

          // Yaw
          float x1 = lx * cy + lz * sy;
          float z1 = -lx * sy + lz * cy;
          // Pitch
          float y2 = lyCentered * cp - z1 * sp;
          float z2 = lyCentered * sp + z1 * cp;

          vec3 n1 = vec3(a_norm.x * cy + a_norm.z * sy, a_norm.y, -a_norm.x * sy + a_norm.z * cy);
          vec3 n2 = vec3(n1.x, n1.y * cp - n1.z * sp, n1.y * sp + n1.z * cp);

          float scale = u_zoom * 1.45;
          float sx = (x1 * scale) / aspect;
          float syOut = (y2 * scale) + u_focusY;

          v_norm = normalize(n2);
          v_ly = ly;
          v_local = vec3(sin(theta) * r, ly, cos(theta) * r);

          gl_Position = vec4(sx, syOut, z2 * 0.3 + 0.5, 1.0);
        }`;

        const fs = `#version 300 es
        precision highp float;
        in vec3 v_norm;
        in float v_ly;
        in vec3 v_local;

        uniform float u_time;
        uniform float u_pulseSpeed;
        uniform float u_glowBoost;
        uniform float u_bandMin;
        uniform float u_bandMax;

        out vec4 outColor;

        void main() {
          vec3 N = normalize(v_norm);
          vec3 V = vec3(0.0, 0.0, 1.0);

          vec3 L_sun = normalize(vec3(0.6, 0.8, 0.7));
          vec3 L_sky = normalize(vec3(-0.7, 0.4, 0.5));
          float diffSun = max(dot(N, L_sun), 0.0);
          float diffSky = max(dot(N, L_sky), 0.0);
          vec3 H = normalize(L_sun + V);
          float spec = pow(max(dot(N, H), 0.0), 48.0);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

          vec3 albedo = vec3(0.92, 0.906, 0.88);
          if (v_ly < 0.062) albedo = vec3(0.76, 0.75, 0.72);
          else if (v_ly > 0.935) albedo = vec3(0.87, 0.86, 0.83);

          float seam = smoothstep(0.005, 0.0, abs(v_ly - 0.062)) + smoothstep(0.005, 0.0, abs(v_ly - 0.935));
          albedo *= (1.0 - seam * 0.35);

          float inBand = smoothstep(0.24, 0.255, v_ly) * (1.0 - smoothstep(0.765, 0.78, v_ly));
          float frontWin = smoothstep(-0.22, 0.22, v_local.z);
          float cavityMask = inBand * frontWin;

          float slatPos = fract((v_ly - 0.25) / 0.52 * 20.0);
          float isSlat = smoothstep(0.18, 0.32, slatPos) * (1.0 - smoothstep(0.58, 0.72, slatPos));
          float pulse = 0.55 + 0.45 * sin(u_time * u_pulseSpeed);
          vec3 sageGlow = vec3(0.55, 0.78, 0.64) * (0.14 + 0.14 * pulse) * u_glowBoost * (1.0 - abs(v_local.x) * 0.6);
          vec3 intakeCol = mix(vec3(0.13, 0.145, 0.13) + sageGlow, vec3(0.42, 0.44, 0.415) * (0.7 + 0.5 * slatPos), isSlat);
          albedo = mix(albedo, intakeCol, cavityMask * 0.96);

          vec2 ctrlDelta = vec2(v_local.x, (v_ly - 0.135) * 3.1);
          float ctrlDist = length(ctrlDelta);
          float ctrlRing = smoothstep(0.012, 0.0, abs(ctrlDist - 0.115)) * step(0.0, v_local.z);
          float ledDot = smoothstep(0.028, 0.012, ctrlDist) * step(0.0, v_local.z);
          albedo = mix(albedo, vec3(0.60, 0.62, 0.58), ctrlRing * 0.85);

          vec3 lit = albedo * (0.40 + diffSun * 0.65 * vec3(1.0, 0.98, 0.94) + diffSky * 0.26 * vec3(0.82, 0.91, 0.99));
          lit += vec3(1.0, 0.98, 0.95) * spec * mix(0.32, 0.07, cavityMask);
          lit += vec3(0.75, 0.88, 0.96) * fresnel * 0.18;
          lit = mix(lit, vec3(0.52, 0.82, 0.64) * (1.1 + 0.25 * pulse) * u_glowBoost, ledDot);

          // Subtle highlight rim on active inspected component
          float inFocus = smoothstep(u_bandMin, u_bandMin + 0.02, v_ly) * (1.0 - smoothstep(u_bandMax - 0.02, u_bandMax, v_ly));
          lit += vec3(0.48, 0.72, 0.58) * fresnel * inFocus * 0.22;

          outColor = vec4(lit, 1.0);
        }`;

        const vS = compile(gl.VERTEX_SHADER, vs);
        const fS = compile(gl.FRAGMENT_SHADER, fs);
        if (!vS || !fS) return;
        const prog = gl.createProgram();
        gl.attachShader(prog, vS);
        gl.attachShader(prog, fS);
        gl.linkProgram(prog);
        gl.useProgram(prog);

        const RADIAL = 72, RINGS = 40;
        const pos = [], norm = [], idx = [];
        function profileR(t) {
          if (t < 0.055) return 1.06 - (t / 0.055) * 0.04;
          if (t > 0.94) return 0.82 - ((t - 0.94) / 0.06) * 0.22;
          const nt = (t - 0.055) / 0.885;
          return 1.0 - nt * 0.14 + Math.sin(nt * Math.PI) * 0.09;
        }
        for (let y = 0; y <= RINGS; y++) {
          const ly = y / RINGS;
          const r = profileR(ly);
          const dr = profileR(Math.min(1, ly + 0.01)) - profileR(Math.max(0, ly - 0.01));
          for (let x = 0; x <= RADIAL; x++) {
            const tn = x / RADIAL;
            const th = tn * Math.PI * 2;
            pos.push(tn, ly, r);
            norm.push(Math.sin(th), -dr * 0.8, Math.cos(th));
          }
        }
        for (let y = 0; y < RINGS; y++) {
          for (let x = 0; x < RADIAL; x++) {
            const i0 = y * (RADIAL + 1) + x;
            idx.push(i0, i0 + RADIAL + 1, i0 + 1, i0 + 1, i0 + RADIAL + 1, i0 + RADIAL + 2);
          }
        }

        const pBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, pBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.STATIC_DRAW);
        const aP = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(aP);
        gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);

        const nBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, nBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(norm), gl.STATIC_DRAW);
        const aN = gl.getAttribLocation(prog, 'a_norm');
        gl.enableVertexAttribArray(aN);
        gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);

        const iBuf = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, iBuf);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

        const uRes = gl.getUniformLocation(prog, 'u_resolution');
        const uYaw = gl.getUniformLocation(prog, 'u_yaw');
        const uPitch = gl.getUniformLocation(prog, 'u_pitch');
        const uZoom = gl.getUniformLocation(prog, 'u_zoom');
        const uFocusY = gl.getUniformLocation(prog, 'u_focusY');
        const uTime = gl.getUniformLocation(prog, 'u_time');
        const uPulse = gl.getUniformLocation(prog, 'u_pulseSpeed');
        const uGlow = gl.getUniformLocation(prog, 'u_glowBoost');
        const uBMin = gl.getUniformLocation(prog, 'u_bandMin');
        const uBMax = gl.getUniformLocation(prog, 'u_bandMax');

        gl.enable(gl.DEPTH_TEST);

        function renderCloseup(now) {
          if (!state.open) return;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = Math.max(1, Math.floor(closeupCanvas.clientWidth * dpr));
          const h = Math.max(1, Math.floor(closeupCanvas.clientHeight * dpr));
          if (closeupCanvas.width !== w || closeupCanvas.height !== h) {
            closeupCanvas.width = w;
            closeupCanvas.height = h;
            gl.viewport(0, 0, w, h);
          }

          state.yaw += (state.targetYaw - state.yaw) * 0.12;
          state.pitch += (state.targetPitch - state.pitch) * 0.12;
          state.zoom += (state.targetZoom - state.zoom) * 0.12;
          state.focusY += (state.targetFocusY - state.focusY) * 0.12;

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.uniform2f(uRes, w, h);
          gl.uniform1f(uYaw, state.yaw);
          gl.uniform1f(uPitch, state.pitch);
          gl.uniform1f(uZoom, state.zoom);
          gl.uniform1f(uFocusY, state.focusY);
          gl.uniform1f(uTime, now * 0.001);
          gl.uniform1f(uPulse, state.pulseSpeed);
          gl.uniform1f(uGlow, state.glowBoost);
          gl.uniform1f(uBMin, state.bandMin);
          gl.uniform1f(uBMax, state.bandMax);
          gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);

          requestAnimationFrame(renderCloseup);
        }
      }

      initParallaxClouds();
      initWebGL2Scene();
      initPollen();
      initCloseupView();
    })();
