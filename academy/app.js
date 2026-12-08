'use strict';
const video = document.getElementById('welcome-video');
const wrap = document.getElementById('video-wrap');
const cover = document.getElementById('play-button');
const error = document.getElementById('video-error');
const download = document.getElementById('download-video');
const mobileScreen = matchMedia('(max-width: 640px)');
let currentFormat;
function selectVideo() {
  const format = mobileScreen.matches ? 'mobile' : 'desktop';
  if (format === currentFormat) return;
  const time = video.currentTime || 0;
  const wasPlaying = !video.paused && !video.ended;
  currentFormat = format;
  wrap.classList.toggle('portrait', format === 'mobile');
  video.poster = `media/poster-${format}.jpg`;
  video.src = `media/welcome-${format}.mp4`;
  download.href = video.src;
  error.hidden = true;
  video.controls = true;
  video.preload = time > 0 ? 'metadata' : 'none';
  if (time > 0) video.addEventListener('loadedmetadata', () => { video.currentTime = Math.min(time, video.duration); }, { once: true });
  if (wasPlaying) video.play().catch(() => { cover.hidden = false; });
}
selectVideo();
mobileScreen.addEventListener('change', selectVideo);
cover.addEventListener('click', async () => {
  cover.disabled = true;
  try { await video.play(); cover.hidden = true; error.hidden = true; }
  catch { error.hidden = false; cover.hidden = false; }
  finally { cover.disabled = false; }
});
video.addEventListener('play', () => { cover.hidden = true; });
video.addEventListener('ended', () => { cover.hidden = false; });
video.addEventListener('error', () => { error.hidden = false; cover.hidden = false; });
