export function mountBloodshotReel(root: ParentNode): void {
  const frame = root.querySelector<HTMLElement>("[data-bloodshot-reel]");
  if (!frame) return;
  const video = frame.querySelector<HTMLVideoElement>("video");
  const play = frame.querySelector<HTMLButtonElement>(".bloodshot-play");
  if (!video || !play) return;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const start = (): void => {
    if (!video.getAttribute("src")) {
      video.setAttribute("src", "./demos/bloodshot/d20-bloodshot.mp4");
    }
    frame.classList.add("is-playing");
    play.hidden = true;
    video.hidden = false;
    void video.play().catch(() => {
      play.hidden = false;
    });
  };

  play.addEventListener("click", start);

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      if (!visible && !video.paused) video.pause();
    },
    { threshold: 0.2 },
  );
  observer.observe(frame);

  if (reduced) video.removeAttribute("autoplay");
}
