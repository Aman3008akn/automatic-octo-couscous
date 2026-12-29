// Draw only while a burst is visible. A second click restarts the same canvas.
export function showFireworks(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const { clientWidth: width, clientHeight: height } = canvas;
  const scale = Math.min(window.devicePixelRatio, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  context.scale(scale, scale);
  context.globalCompositeOperation = "lighter";
  context.lineCap = "round";
  context.lineWidth = Math.max(1.25, width / 720);

  const portrait = height > width;
  const centers: [number, number][] = portrait
    ? [[0.22, 0.57], [0.81, 0.6], [0.5, 0.52], [0.1, 0.32], [0.92, 0.24]]
    : [[0.59, 0.24], [0.86, 0.22], [0.45, 0.41], [0.72, 0.3], [0.94, 0.48]];
  const radius = Math.min(width, height) * 0.32;
  const sparks = centers.flatMap(([x, y], burst) =>
    Array.from({ length: 62 }, (_, index) => {
      const angle = (index + Math.random()) * Math.PI * 2 / 62;
      const speed = radius * (0.3 + Math.random() * 0.8);
      return {
        x: x * width, y: y * height,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        start: burst * 0.36, life: 0.9 + Math.random() * 0.85,
        color: index % 3 === 0 ? "#fffadd" : burst % 2 ? "#91ccff" : "#ffb544",
      };
    })
  );

  let frame: number;
  const start = performance.now();
  const draw = (now: number) => {
    const elapsed = (now - start) / 1000;
    context.clearRect(0, 0, width, height);
    for (const spark of sparks) {
      const age = elapsed - spark.start;
      if (age < 0 || age >= spark.life) continue;
      const trail = Math.max(0, age - 0.065);
      const distance = 1 - Math.exp(-2.5 * age);
      const previous = 1 - Math.exp(-2.5 * trail);
      const gravity = radius * 0.23;
      context.globalAlpha = 1 - age / spark.life;
      context.strokeStyle = spark.color;
      context.beginPath();
      context.moveTo(spark.x + spark.vx * previous, spark.y + spark.vy * previous + gravity * trail * trail);
      context.lineTo(spark.x + spark.vx * distance, spark.y + spark.vy * distance + gravity * age * age);
      context.stroke();
    }
    if (elapsed < 3.2) frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
