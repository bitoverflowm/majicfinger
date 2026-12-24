"use client";

import Link from "next/link";
import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

import { cn } from "@/lib/utils";

const vertex = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`;

const ramp = [
  0x06050f, 0x2410a8, 0x7a1fff, 0xff2fa8, 0xff7a45, 0xffc27a, 0xff4fa0, 0x5a18d8, 0x0a0828, 0x0a48e8,
  0x12c8ff, 0x7dffd0, 0x0a86d0, 0x120a50,
].map(
  (hex) =>
    `vec3(${[16, 8, 0].map((shift) => (((hex >> shift) & 255) / 255).toFixed(3)).join(",")})`,
);

/** Thin-film interference: surface thickness picks the oil-slick colour. */
const fragment = `#version 300 es
precision highp float;
uniform vec2 size, hand, pull;
uniform vec3 drops[4];
uniform float time, press, order, energy;
out vec4 color;

const vec3 ramp[14] = vec3[](${ramp.join(",")});

void main() {
  vec2 p = vec2(gl_FragCoord.x - .5 * size.x, .5 * size.y - gl_FragCoord.y) / size.y;

  float swell = 0.;
  vec2 bend = vec2(0);
  for (int i = 0; i < 4; i++) for (float edge = -1.; edge < 2.; edge++) {
    vec2 away = p - vec2(drops[i].x, edge == 0. ? drops[i].y : edge - drops[i].y);
    float front = length(away) - drops[i].z * 3.4;
    float wave = exp(-front * front * 2.6 - drops[i].z * 2.1) * sin(front * 6.);
    swell += wave;
    bend += normalize(away + 1e-4) * wave;
  }

  vec2 reach = p - hand;
  float near = exp(-dot(reach, reach) * 5.);
  vec2 q = p - pull * near + bend * .2 + reach * near * press * 2.4;
  q = mat2(.98, .2, -.2, .98) * q * vec2(.62, 1.5) + vec2(time * .05, 0);
  for (float i = 1.; i < 4.; i++)
    q += .5 / i * cos(q.yx * 1.8 * i + time * vec2(.19, -.15) + i * 2.1);

  float thickness = .75 + .24 * sin(q.x * 1.5 + q.y * 1.3) + order * .29 + swell * .2 + near * press * .42;
  float band = fract(thickness) * 14.;
  vec3 light = mix(ramp[int(band)], ramp[(int(band) + 1) % 14], smoothstep(0., 1., fract(band)));
  light *= .45 + .65 * smoothstep(-.8, .7, sin(q.y * 1.9 - q.x * .9 + 1.)) + energy * .3;
  light += max(swell, 0.) * vec3(.22, .2, .3);
  light *= 1. - near * near * press * .6;

  float label = exp(-pow(abs(p.x) / 1.35, 6.) - pow(abs(p.y) / .3, 4.));
  float grey = dot(light * light, vec3(.2126, .7152, .0722));
  light *= mix(1., min(1., sqrt(.055 / max(grey, .001))), label);
  color = vec4(light, 1);
}`;

type OilSlickInput = {
  hand: [number, number];
  pull: [number, number];
  pressed: boolean;
  order: number;
  energy: number;
  drops: [number, number, number][];
};

export function RainbowButtonOilSlick({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const film = useRef<HTMLCanvasElement>(null);
  const cast = useRef<HTMLCanvasElement>(null);
  const input = useRef<OilSlickInput>({
    hand: [0, 0],
    pull: [0, 0],
    pressed: false,
    order: 0,
    energy: 0,
    drops: Array.from({ length: 4 }, () => [0, 0, 99]),
  });

  useEffect(() => {
    const canvas = film.current;
    const gl = canvas?.getContext("webgl2", { alpha: false });
    const program = gl?.createProgram();
    if (!canvas || !gl || !program) return;

    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(shader));
        gl.deleteShader(shader);
        return;
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error(gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    const at = (name: string) => gl.getUniformLocation(program, name);
    const glow = cast.current?.getContext("2d");
    const press = { x: 0, v: 0 };
    const order = { x: input.current.order, v: 0 };
    const pull = [
      { x: 0, v: 0 },
      { x: 0, v: 0 },
    ];
    const spring = (s: { x: number; v: number }, to: number, k: number, c: number, dt: number) => {
      s.v += ((to - s.x) * k - s.v * c) * dt;
      s.x += s.v * dt;
    };
    let time = 8;
    let last = 0;
    let frame = 0;

    const draw = (now: number) => {
      const state = input.current;
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      state.energy *= Math.exp(-1.7 * dt);
      time += dt * (1 + state.energy * 7);
      for (const drop of state.drops) drop[2] += dt;
      spring(press, state.pressed ? 1 : 0, 420, state.pressed ? 34 : 16, dt);
      spring(order, state.order, 26, 7, dt);
      pull.forEach((axis, i) => {
        axis.v += state.pull[i] * 9;
        state.pull[i] = 0;
        spring(axis, 0, 38, 6, dt);
      });

      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(at("size"), canvas.width, canvas.height);
      gl.uniform2f(at("hand"), state.hand[0], state.hand[1]);
      gl.uniform2f(at("pull"), pull[0].x, pull[1].x);
      gl.uniform3fv(at("drops"), state.drops.flat());
      gl.uniform1f(at("time"), time);
      gl.uniform1f(at("press"), press.x);
      gl.uniform1f(at("order"), order.x);
      gl.uniform1f(at("energy"), state.energy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (glow) {
        glow.drawImage(canvas, 0, 0, 24, 8);
        glow.canvas.style.opacity = `${Math.min(1, 0.55 + state.energy * 0.5 - press.x * 0.35)}`;
        glow.canvas.style.scale = `${1 + state.energy * 0.08 - press.x * 0.05} ${1 + state.energy * 0.45 - press.x * 0.2}`;
      }
      if (!reduceMotion) frame = requestAnimationFrame(draw);
    };

    const observer = new IntersectionObserver((entries) => {
      cancelAnimationFrame(frame);
      if (entries.at(-1)?.isIntersecting) frame = requestAnimationFrame(draw);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      gl.deleteProgram(program);
    };
  }, [reduceMotion]);

  function touch(event: PointerEvent<HTMLAnchorElement>, pressed?: boolean) {
    const box = event.currentTarget.getBoundingClientRect();
    const state = input.current;
    const hand: [number, number] = [
      (event.clientX - box.left - box.width / 2) / box.height,
      (event.clientY - box.top) / box.height - 0.5,
    ];
    if (event.type === "pointermove") {
      state.pull = [
        state.pull[0] + hand[0] - state.hand[0],
        state.pull[1] + hand[1] - state.hand[1],
      ];
    }
    state.hand = hand;
    if (pressed !== undefined) state.pressed = pressed;
  }

  function ripple(keyboard: boolean) {
    const state = input.current;
    const [x, y] = keyboard ? [0, 0] : state.hand;
    state.drops = [...state.drops.slice(1), [x, y, 0]];
    state.energy = Math.min(state.energy + 1, 1.6);
  }

  return (
    <Link
      href={href}
      data-get-full-access=""
      onPointerMove={touch}
      onPointerDown={(event) => touch(event, true)}
      onPointerUp={(event) => touch(event, false)}
      onPointerCancel={(event) => touch(event, false)}
      onPointerLeave={(event) => touch(event, false)}
      onClick={(event) => ripple(event.detail === 0)}
      className={cn(
        "relative isolate inline-flex h-10 shrink-0 items-center justify-center overflow-visible rounded-full px-4 text-sm font-semibold tracking-[-0.01em] text-white",
        "transition-[scale] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500",
        "motion-safe:active:scale-[.97] motion-reduce:transition-none",
        className,
      )}
    >
      <canvas
        ref={cast}
        width={24}
        height={8}
        aria-hidden="true"
        className="absolute inset-x-0 top-2 -bottom-2 -z-20 size-full opacity-55 blur-[13px] brightness-[1.4] saturate-150"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 -z-10 overflow-hidden rounded-[inherit] bg-[#0a0828] bg-[radial-gradient(ellipse_at_10%_0%,#5a18d8,transparent_50%),radial-gradient(ellipse_at_95%_90%,#0a6aa8,transparent_50%)]"
      >
        <canvas ref={film} className="absolute inset-0 size-full" />
        <span className="absolute inset-0 rounded-[inherit] bg-[linear-gradient(#ffffff38,transparent_38%)] shadow-[inset_0_1px_1px_#ffffffd9,inset_0_0_0_1px_#ffffff40,inset_0_-6px_10px_-4px_#0009]" />
      </span>
      <span className="relative z-10 [text-shadow:0_1px_3px_#000]">{children}</span>
    </Link>
  );
}
