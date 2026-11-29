import { $ } from '../ui/dom.js';
import { toast } from '../ui/feedback.js';

import musicUrl from '../assets/audio/night-mist-background.mp3';

function initMusic() {
  const musicToggle = $('#musicToggle'),
    musicPlayer = $('#musicPlayer');
  musicPlayer.src = musicUrl;
  const musicUnlock = new AbortController();
  function playMusic() {
    musicPlayer.play().catch((error) => {
      if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') toast('背景音乐加载失败');
    });
  }
  function updateMusicButton() {
    const playing = !musicPlayer.paused;
    musicToggle.setAttribute('aria-pressed', String(playing));
    musicToggle.title = (playing ? '暂停' : '播放') + '《夜雾》';
    musicToggle.setAttribute('aria-label', musicToggle.title);
  }
  musicPlayer.addEventListener('playing', () => {
    musicUnlock.abort();
    updateMusicButton();
  });
  musicPlayer.addEventListener('pause', updateMusicButton);
  musicToggle.addEventListener('click', () => {
    musicUnlock.abort();
    if (musicPlayer.paused) playMusic();
    else musicPlayer.pause();
  });
  for (const event of ['pointerup', 'click', 'keydown']) {
    document.addEventListener(
      event,
      (e) => {
        if (e.isTrusted && !musicToggle.contains(e.target) && musicPlayer.paused) playMusic();
      },
      { capture: true, signal: musicUnlock.signal },
    );
  }
  playMusic();
}

export { initMusic };
