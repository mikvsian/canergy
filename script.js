if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
}
window.scrollTo(0, 0);
if (window.location.hash) {
    history.replaceState(null, null, window.location.pathname);
}

document.addEventListener('DOMContentLoaded', () => {
    const heroSection = document.getElementById('hero');
    let lastBubbleTime = 0;

    heroSection.addEventListener('mousemove', (e) => {
        const now = Date.now();
        if (now - lastBubbleTime < 35) return;
        lastBubbleTime = now;
        const rect = heroSection.getBoundingClientRect();
        createBubble(e.clientX - rect.left, e.clientY - rect.top);
    });

    function createBubble(x, y) {
        const bubble = document.createElement('img');
        bubble.src = 'bubble.png';
        bubble.classList.add('soda-bubble');
        const size = Math.floor(Math.random() * 17) + 10;
        bubble.style.width = `${size}px`;
        bubble.style.height = `${size}px`;
        bubble.style.left = `${x + (Math.random() - 0.5) * 16}px`;
        bubble.style.top = `${y + (Math.random() - 0.5) * 16}px`;
        bubble.style.setProperty('--drift-x', `${(Math.random() - 0.5) * 60}px`);
        const duration = (Math.random() * 0.6 + 0.8).toFixed(2);
        bubble.style.animationDuration = `${duration}s`;
        heroSection.appendChild(bubble);
        setTimeout(() => bubble.remove(), duration * 1000);
    }

    const revealBlock = document.querySelector('.reveal-block');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) revealBlock.classList.add('visible');
        });
    }, { threshold: 0.25 });
    if (revealBlock) observer.observe(revealBlock);

    const supportBtn = document.getElementById('support-btn');
    const supportToast = document.getElementById('support-toast');
    let toastTimeout;

    supportBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const rect = supportBtn.getBoundingClientRect();
        supportToast.style.left = `${rect.left + rect.width / 2}px`;
        supportToast.classList.add('show');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => supportToast.classList.remove('show'), 1800);
    });

    init3DCan('can-3d-canvas', 'Can_3d.glb');
});

async function init3DCan(canvasId, glbUrl) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true }) || canvas.getContext('webgl', { alpha: true, antialias: true });
    if (!gl) return;

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = canvas.clientWidth * dpr;
        const h = canvas.clientHeight * dpr;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
            gl.viewport(0, 0, w, h);
        }
    }
    window.addEventListener('resize', resize);
    resize();

    const response = await fetch(glbUrl);
    const buffer = await response.arrayBuffer();
    const view = new DataView(buffer);
    const jsonLength = view.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
    const binBuffer = buffer.slice(20 + jsonLength + 8);

    function getAccessorData(idx) {
        const acc = gltf.accessors[idx];
        const bv = gltf.bufferViews[acc.bufferView];
        const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
        const count = acc.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
        if (acc.componentType === 5126) return new Float32Array(binBuffer, offset, count);
        if (acc.componentType === 5123) return new Uint16Array(binBuffer, offset, count);
        if (acc.componentType === 5125) return new Uint32Array(binBuffer, offset, count);
        return new Uint8Array(binBuffer, offset, count);
    }

    const textures = [];
    if (gltf.images) {
        for (let i = 0; i < gltf.images.length; i++) {
            const imgInfo = gltf.images[i];
            const bv = gltf.bufferViews[imgInfo.bufferView];
            const blob = new Blob([new Uint8Array(binBuffer, bv.byteOffset || 0, bv.byteLength)], { type: imgInfo.mimeType || 'image/png' });
            const img = new Image();
            await new Promise(r => { img.onload = r; img.src = URL.createObjectURL(blob); });
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.generateMipmap(gl.TEXTURE_2D);
            textures[i] = tex;
        }
    }

    const vsSrc = `attribute vec3 aPos; attribute vec3 aNorm; attribute vec2 aUv; uniform mat4 uProj, uView, uModel; varying vec3 vNorm, vWorldPos; varying vec2 vUv; void main() { vec4 wp = uModel * vec4(aPos, 1.0); vWorldPos = wp.xyz; vNorm = mat3(uModel) * aNorm; vUv = aUv; gl_Position = uProj * uView * wp; }`;
    const fsSrc = `precision highp float; varying vec3 vNorm, vWorldPos; varying vec2 vUv; uniform sampler2D uTex; uniform bool uHasTex; uniform vec4 uBaseColor; uniform float uMetallic, uRoughness; void main() { vec3 N = normalize(vNorm); vec3 V = normalize(vec3(0.0, 0.0, 3.5) - vWorldPos); vec3 R = reflect(-V, N); float bar1 = exp(-min(pow((R.x + 0.42) * 7.5, 2.0), 25.0)) * 1.15; float bar2 = exp(-min(pow((R.x + 0.14) * 11.0, 2.0), 25.0)) * 0.75; float rimRight = exp(-min(pow((R.x - 0.86) * 9.0, 2.0), 25.0)) * 0.55; float darkBody = 1.0 - smoothstep(-0.15, 0.55, R.x) * 0.65; vec3 mintLight = vec3(0.76, 0.98, 0.94); vec3 baseShadow = vec3(0.07, 0.15, 0.16) * darkBody + vec3(0.11, 0.23, 0.24) * (1.0 - darkBody); vec3 albedo = (uHasTex ? texture2D(uTex, vUv).rgb : vec3(1.0)) * uBaseColor.rgb; vec3 L1 = normalize(vec3(-2.2, 2.0, 3.2)); float diff = pow(max(dot(N, L1), 0.0), 1.6) * 0.32; float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 64.0) * 0.95; float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6) * 0.38; vec3 color = albedo * (baseShadow + mintLight * (bar1 + bar2 + rimRight + diff)) + vec3(0.82, 1.0, 0.96) * (spec + fresnel); gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0); }`;
    function makeShader(type, src) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, makeShader(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, makeShader(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const locPos = gl.getAttribLocation(prog, 'aPos');
    const locNorm = gl.getAttribLocation(prog, 'aNorm');
    const locUv = gl.getAttribLocation(prog, 'aUv');
    const uProj = gl.getUniformLocation(prog, 'uProj');
    const uView = gl.getUniformLocation(prog, 'uView');
    const uModel = gl.getUniformLocation(prog, 'uModel');
    const uTex = gl.getUniformLocation(prog, 'uTex');
    const uHasTex = gl.getUniformLocation(prog, 'uHasTex');
    const uBaseColor = gl.getUniformLocation(prog, 'uBaseColor');
    const uMetallic = gl.getUniformLocation(prog, 'uMetallic');
    const uRoughness = gl.getUniformLocation(prog, 'uRoughness');

    const drawCalls = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (const mesh of gltf.meshes) {
        for (const prim of mesh.primitives) {
            const pos = getAccessorData(prim.attributes.POSITION);
            for (let i = 0; i < pos.length; i += 3) {
                minX = Math.min(minX, pos[i]); maxX = Math.max(maxX, pos[i]);
                minY = Math.min(minY, pos[i + 1]); maxY = Math.max(maxY, pos[i + 1]);
                minZ = Math.min(minZ, pos[i + 2]); maxZ = Math.max(maxZ, pos[i + 2]);
            }
            const norm = prim.attributes.NORMAL !== undefined ? getAccessorData(prim.attributes.NORMAL) : new Float32Array(pos.length);
            const uv = prim.attributes.TEXCOORD_0 !== undefined ? getAccessorData(prim.attributes.TEXCOORD_0) : new Float32Array((pos.length / 3) * 2);
            const idx = getAccessorData(prim.indices);

            const makeBuf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
            const mat = prim.material !== undefined ? gltf.materials[prim.material] : {};
            const pbr = mat.pbrMetallicRoughness || {};
            const tex = pbr.baseColorTexture !== undefined ? textures[gltf.textures[pbr.baseColorTexture.index].source] : null;

            drawCalls.push({
                posBuf: makeBuf(gl.ARRAY_BUFFER, pos),
                normBuf: makeBuf(gl.ARRAY_BUFFER, norm),
                uvBuf: makeBuf(gl.ARRAY_BUFFER, uv),
                idxBuf: makeBuf(gl.ELEMENT_ARRAY_BUFFER, idx),
                count: idx.length,
                idxType: idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
                tex,
                baseColor: pbr.baseColorFactor || [0.85, 0.88, 0.9, 1.0],
                metallic: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.7,
                roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.35
            });
        }
    }

    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    const baseScale = 2 / (Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1);

    let rotY = 0, rotX = 0.12, rotZ = 0, targetRotY = 0, targetRotX = 0.12, targetRotZ = 0;
    let velY = 0, velX = 0, isDragging = false, prevX = 0, prevY = 0;

    // Управление мышью (ПК)
    canvas.addEventListener('mousedown', (e) => {
        isDragging = true;
        velY = 0;
        velX = 0;
        prevX = e.clientX;
        prevY = e.clientY;
    });

    window.addEventListener('mouseup', () => {
        isDragging = false;
        targetRotZ = 0;
    });

    window.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        velY = dx * 0.020;
        velX = dy * 0.012;
        targetRotY += velY;
        targetRotX = Math.max(-0.48, Math.min(0.48, targetRotX + velX));
        targetRotZ = Math.max(-0.32, Math.min(0.32, targetRotZ - dx * 0.007));
        prevX = e.clientX;
        prevY = e.clientY;
    });

    // Управление пальцем (Смартфоны)
    canvas.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        isDragging = true;
        velY = 0;
        velX = 0;
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
    }, { passive: true });

    window.addEventListener('touchend', () => {
        isDragging = false;
        targetRotZ = 0;
    });

    window.addEventListener('touchmove', (e) => {
        if (!isDragging || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - prevX;
        const dy = e.touches[0].clientY - prevY;
        velY = dx * 0.022;
        velX = dy * 0.012;
        targetRotY += velY;
        targetRotX = Math.max(-0.48, Math.min(0.48, targetRotX + velX));
        targetRotZ = Math.max(-0.32, Math.min(0.32, targetRotZ - dx * 0.007));
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
    }, { passive: true });

    gl.enable(gl.DEPTH_TEST);

    function render() {
        resize();
        if (!isDragging) {
            targetRotY += velY;
            targetRotX = Math.max(-0.48, Math.min(0.48, targetRotX + velX));
            velY *= 0.94;
            velX *= 0.90;

        

        }
        rotY += (targetRotY - rotY) * 0.10;
        rotX += (targetRotX - rotX) * 0.10;
        rotZ += (targetRotZ - rotZ) * 0.08;

        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        const isMobile = window.innerWidth <= 768;
        const camZ = isMobile ? -5.2 : -4.3;
        const scale = isMobile ? baseScale * 0.9 : baseScale;
        const viewMat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, camZ, 1]);

        const aspect = canvas.width / (canvas.height || 1);
        const f = 1.0 / Math.tan(0.65 / 2), nf = 1 / (0.1 - 100.0);
        gl.uniformMatrix4fv(uProj, false, new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, 100.1 * nf, -1, 0, 0, 20 * nf, 0]));
        gl.uniformMatrix4fv(uView, false, viewMat);

        const cx_ = Math.cos(rotX), sx_ = Math.sin(rotX);
        const cy_ = Math.cos(rotY), sy_ = Math.sin(rotY);
        const cz_ = Math.cos(rotZ), sz_ = Math.sin(rotZ);

        const r00 = (cz_ * cy_ - sz_ * sx_ * sy_) * scale;
        const r01 = (sz_ * cy_ + cz_ * sx_ * sy_) * scale;
        const r02 = (-cx_ * sy_) * scale;

        const r10 = (-sz_ * cx_) * scale;
        const r11 = (cz_ * cx_) * scale;
        const r12 = sx_ * scale;

        const r20 = (cz_ * sy_ + sz_ * sx_ * cy_) * scale;
        const r21 = (sz_ * sy_ - cz_ * sx_ * cy_) * scale;
        const r22 = (cx_ * cy_) * scale;

        gl.uniformMatrix4fv(uModel, false, new Float32Array([
            r00, r01, r02, 0,
            r10, r11, r12, 0,
            r20, r21, r22, 0,
            -(r00 * cx + r10 * cy + r20 * cz),
            -(r01 * cx + r11 * cy + r21 * cz),
            -(r02 * cx + r12 * cy + r22 * cz),
            1
        ]));

        for (const dc of drawCalls) {
            gl.bindBuffer(gl.ARRAY_BUFFER, dc.posBuf); gl.enableVertexAttribArray(locPos); gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, dc.normBuf); gl.enableVertexAttribArray(locNorm); gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, dc.uvBuf); gl.enableVertexAttribArray(locUv); gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0);
            gl.uniform4fv(uBaseColor, dc.baseColor); gl.uniform1f(uMetallic, dc.metallic); gl.uniform1f(uRoughness, dc.roughness);
            if (dc.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dc.tex); gl.uniform1i(uTex, 0); gl.uniform1i(uHasTex, 1); }
            else { gl.uniform1i(uHasTex, 0); }
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dc.idxBuf);
            gl.drawElements(gl.TRIANGLES, dc.count, dc.idxType, 0);
        }
        requestAnimationFrame(render);
    }
    render();
}
