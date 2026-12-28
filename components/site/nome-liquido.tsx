"use client";

import { useEffect, useRef } from "react";

/* Mesmo efeito do rodapé do TudoFlow (código do próprio dono), nas cores da Gigachip. */
const RAIO = 0.17; // fração da altura
const FORCA = 0.02; // quanto o fundo se desloca
const DURACAO = 2.4; // segundos até o rastro sumir
const TOTAL = 32; // pontos do rastro
const CORES = { paper: "07111d", ink: "17324a", c1: "01a3ec", c2: "7fdcff", c3: "0a6fc2" };

const VERTEX = `attribute vec2 a_position;varying vec2 uv;
void main(){uv=a_position*.5+.5;gl_Position=vec4(a_position,0.,1.);}`;

const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform sampler2D u_text;
uniform vec2 u_size;
uniform vec4 u_points[32];
uniform float u_time,u_force;
uniform vec3 u_paper,u_ink,u_c1,u_c2,u_c3;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){return .57*noise(p)+.28*noise(p*2.03)+.15*noise(p*4.01);}
float glyph(vec2 p){return texture2D(u_text,clamp(p,vec2(.001),vec2(.999))).r;}
void main(){
  vec2 aspect=vec2(u_size.x/u_size.y,1.);
  vec2 p=uv*aspect;
  float field=0.;vec2 drag=vec2(0.);
  for(int i=0;i<32;i++){
    vec4 point=u_points[i];vec2 delta=p-point.xy*aspect;
    float radius=max(point.w,.001);
    float f=exp(-dot(delta,delta)/(radius*radius))*point.z;
    field=max(field,f);
    drag+=delta*f*.006;
  }
  float n=fbm(p*4.5+vec2(u_time*.16,-u_time*.11));
  float mask=smoothstep(.2,.42,field+(n-.5)*.16*min(field*4.,1.));
  vec2 ripple=vec2(fbm(p*3.2+u_time*.3),fbm(p.yx*3.8-u_time*.26))-.5;
  vec2 displaced=uv+(ripple*u_force*4.+drag)*min(field*2.2,1.)/aspect;
  float plain=glyph(displaced);
  float onde=fract(u_time*.085)*1.7-.35+(uv.y-.5)*.09;
  float raio=exp(-pow((uv.x-onde)*(uv.x>onde?26.:7.),2.));
  vec3 tinta=mix(u_ink*.72,u_ink*1.35,uv.y);
  tinta=mix(tinta,mix(u_c1,vec3(.78,.95,1.),smoothstep(.72,1.,raio)),raio*.9);
  vec3 base=mix(u_paper,tinta,plain);
  float colored=glyph(displaced+vec2(sin(p.y*9.+u_time)*.008,0.));
  float broad=max(colored,max(glyph(displaced+vec2(.006,.005)),glyph(displaced-vec2(.006,.005))));
  float stripes=.5+.5*sin(p.x*7.+p.y*2.+n*2.+u_time*.55);
  vec3 cor=mix(u_c1,u_c2,smoothstep(.05,.65,stripes));
  cor=mix(cor,u_c3,smoothstep(.55,1.,stripes));
  float shine=pow(max(0.,sin(p.x*22.+p.y*2.+n*3.)),10.);
  cor=mix(cor*.95,vec3(.9,.98,1.),shine*.55);
  float bevel=clamp(glyph(displaced+vec2(.003,-.005))-glyph(displaced-vec2(.003,-.005)),-1.,1.);
  cor+=bevel*.24;
  gl_FragColor=vec4(mix(base,mix(u_paper,cor,broad),mask),1.);
}`;

const rgb = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function ligar(root: HTMLElement, canvas: HTMLCanvasElement, titulo: HTMLElement) {
  const calmo = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (calmo.matches) return;
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
  if (!gl) return;

  const shader = (tipo: number, fonte: string) => {
    const s = gl.createShader(tipo)!;
    gl.shaderSource(s, fonte);
    gl.compileShader(s);
    return s;
  };
  const programa = gl.createProgram()!;
  const partes = [shader(gl.VERTEX_SHADER, VERTEX), shader(gl.FRAGMENT_SHADER, FRAGMENT)];
  partes.forEach((s) => gl.attachShader(programa, s));
  gl.linkProgram(programa);
  partes.forEach((s) => gl.deleteShader(s));
  // sem o efeito, o nome continua escrito em texto comum
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) return;
  gl.useProgram(programa);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(programa, "a_position");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = (nome: string) => gl.getUniformLocation(programa, `u_${nome}`);
  const [uSize, uPoints, uTime] = [u("size"), u("points[0]"), u("time")];
  gl.uniform1i(u("text"), 0);
  gl.uniform1f(u("force"), FORCA);
  Object.entries(CORES).forEach(([nome, hex]) => gl.uniform3fv(u(nome), rgb(hex)));
  const textura = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, textura);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);

  const pontos = Array.from({ length: TOTAL }, () => ({ x: 0, y: 0, t: -100 }));
  const valores = new Float32Array(TOTAL * 4);
  let raf = 0;
  let visivel = false;
  let fim = false;
  let w = 1;
  let h = 1;
  let indice = 0;
  let ultimoToque = 0;
  let ultimo: { x: number; y: number } | null = null;

  const desenhar = (agora: number) => {
    raf = 0;
    if (fim) return;
    const t = agora / 1000;
    pontos.forEach((p, i) => {
      const vida = Math.max(0, 1 - (t - p.t) / DURACAO);
      valores.set([p.x, p.y, vida, RAIO * (0.5 + vida * 0.5)], i * 4);
    });
    gl.uniform2f(uSize, w, h);
    gl.uniform4fv(uPoints, valores);
    gl.uniform1f(uTime, t);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    acordar();
  };
  const acordar = () => {
    if (!raf && visivel && !document.hidden && !fim) raf = requestAnimationFrame(desenhar);
  };
  const parar = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    ultimo = null;
  };
  const medir = () => {
    if (fim) return;
    const r = root.getBoundingClientRect();
    w = Math.max(1, r.width);
    h = Math.max(1, r.height);
    const escala = Math.min(devicePixelRatio || 1, 1.5, 1600 / w); // leve também em tela Retina
    canvas.width = Math.max(1, Math.round(w * escala));
    canvas.height = Math.max(1, Math.round(h * escala));
    gl.viewport(0, 0, canvas.width, canvas.height);
    const camada = document.createElement("canvas");
    camada.width = canvas.width;
    camada.height = canvas.height;
    const ctx = camada.getContext("2d");
    if (!ctx) return;
    const texto = titulo.textContent ?? "";
    const familia = getComputedStyle(titulo).fontFamily;
    ctx.fillRect(0, 0, camada.width, camada.height);
    let corpo = camada.height * 1.3;
    ctx.font = `800 ${corpo}px ${familia}`;
    corpo *= Math.min(1, (camada.width * 0.93) / Math.max(1, ctx.measureText(texto).width));
    ctx.font = `800 ${corpo}px ${familia}`;
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    const m = ctx.measureText(texto);
    ctx.fillText(texto, camada.width / 2, (camada.height + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, camada);
    cancelAnimationFrame(raf);
    desenhar(performance.now());
    root.classList.add("is-pronto");
  };
  const mover = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = 1 - (e.clientY - r.top) / r.height;
    const t = performance.now() / 1000;
    if (t - ultimoToque < 0.012) return;
    ultimoToque = t;
    const de = ultimo ?? { x, y };
    const passos = Math.min(10, Math.max(1, Math.ceil(Math.hypot(((x - de.x) * w) / h, y - de.y) / (RAIO * 0.28))));
    for (let i = 1; i <= passos; i++) {
      pontos[indice] = { x: de.x + ((x - de.x) * i) / passos, y: de.y + ((y - de.y) * i) / passos, t };
      indice = (indice + 1) % TOTAL;
    }
    ultimo = { x, y };
    acordar();
  };
  const sair = () => {
    ultimo = null;
  };
  const aba = () => (document.hidden ? parar() : acordar());
  const desligar = () => {
    fim = true;
    parar();
    root.classList.remove("is-pronto");
  };
  const io = new IntersectionObserver(([e]) => {
    visivel = !!e?.isIntersecting;
    if (visivel) acordar();
    else parar();
  });
  const ro = new ResizeObserver(medir);
  io.observe(root);
  ro.observe(root);
  document.fonts?.ready.then(medir);
  root.addEventListener("pointermove", mover, { passive: true });
  root.addEventListener("pointerleave", sair);
  document.addEventListener("visibilitychange", aba);
  canvas.addEventListener("webglcontextlost", desligar);
  return () => {
    desligar();
    io.disconnect();
    ro.disconnect();
    root.removeEventListener("pointermove", mover);
    root.removeEventListener("pointerleave", sair);
    document.removeEventListener("visibilitychange", aba);
    canvas.removeEventListener("webglcontextlost", desligar);
    gl.deleteTexture(textura);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(programa);
  };
}

/** Nome gigante do rodapé (D88): um brilho atravessa as letras e o mouse as transforma em líquido. */
export function NomeLiquido() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const titulo = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (root.current && canvas.current && titulo.current) return ligar(root.current, canvas.current, titulo.current);
  }, []);
  return (
    <div ref={root} className="ft-nome" aria-hidden="true">
      <canvas ref={canvas} />
      <p ref={titulo}>GIGACHIP</p>
    </div>
  );
}
